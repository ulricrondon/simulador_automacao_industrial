#include "sim/project/document.hpp"
#include "sim/core/conveyor.hpp"
#include <gtest/gtest.h>
#include <nlohmann/json.hpp>
#include <algorithm>
#include <chrono>
#include <fstream>
#include <set>
#include <sstream>
#include <vector>

namespace {
using namespace sim::project;
using Json = nlohmann::json;
const std::filesystem::path examples = std::filesystem::path(SIM_FIXTURES_DIR).parent_path().parent_path() / "examples";
std::string slurp(const std::filesystem::path& path) {
    std::ifstream stream(path, std::ios::binary);
    std::stringstream text;
    text << stream.rdbuf();
    return text.str();
}
std::vector<std::filesystem::path> documents() {
    std::vector<std::filesystem::path> paths{std::filesystem::path(SIM_FIXTURES_DIR) / "project-v1.json"};
    for (const auto& entry : std::filesystem::directory_iterator(examples)) {
        if (entry.path().extension() == ".json") { paths.push_back(entry.path()); }
    }
    std::sort(paths.begin(), paths.end());
    return paths;
}
struct Outcome {
    bool accepted{};
    ErrorCode code{};
    std::string message;
};
// Frozen copy of the JSON stage that parse() used before the SAX pre-check: the oracle for
// equivalence. Everything after this stage is unchanged code.
Outcome reference_json_stage(const std::string& text) {
    try {
        std::vector<std::set<std::string>> object_keys;
        const auto callback = [&object_keys](int depth, Json::parse_event_t event, Json& value) {
            if (depth > 64) { throw Error(ErrorCode::limit, "Project JSON nesting exceeds 64"); }
            if (event == Json::parse_event_t::object_start) { object_keys.emplace_back(); }
            if (event == Json::parse_event_t::key &&
                !object_keys.back().insert(value.get<std::string>()).second) {
                throw Error(ErrorCode::invalid_json, "Duplicate JSON object key");
            }
            if (event == Json::parse_event_t::object_end) { object_keys.pop_back(); }
            if (event == Json::parse_event_t::value && value.is_number_float()) {
                throw Error(ErrorCode::invalid_json, "Project format requires exact integer numbers");
            }
            return true;
        };
        const auto json = Json::parse(text.begin(), text.end(), callback);
        (void)json;
        return {true, {}, {}};
    } catch (const Error& error) {
        return {false, error.code(), error.what()};
    } catch (const Json::exception& error) {
        return {false, ErrorCode::invalid_json, error.what()};
    }
}
Outcome actual(const std::string& text) {
    try {
        const auto document = parse(text);
        (void)document;
        return {true, {}, {}};
    } catch (const Error& error) {
        return {false, error.code(), error.what()};
    }
}
bool json_stage_message(const std::string& message) {
    return message == "Project JSON nesting exceeds 64" || message == "Duplicate JSON object key" ||
           message == "Project format requires exact integer numbers" || message.rfind("[json.exception.parse_error", 0) == 0;
}
// Rejected by the old stage: same code and same message. Accepted by it: whatever follows may
// still reject, but never with a JSON-stage error.
void expect_equivalent(const std::string& text, std::size_t& rejected, std::size_t& accepted) {
    const auto expected = reference_json_stage(text);
    const auto result = actual(text);
    if (!expected.accepted) {
        ++rejected;
        ASSERT_FALSE(result.accepted) << text.substr(0, 120);
        EXPECT_EQ(result.code, expected.code) << text.substr(0, 120);
        EXPECT_EQ(result.message, expected.message) << text.substr(0, 120);
    } else {
        ++accepted;
        if (!result.accepted) { EXPECT_FALSE(json_stage_message(result.message)) << result.message << " for " << text.substr(0, 120); }
    }
}
std::string replace_once(std::string text, const std::string& from, const std::string& to) {
    const auto at = text.find(from);
    EXPECT_NE(at, std::string::npos) << from;
    if (at != std::string::npos) { text.replace(at, from.size(), to); }
    return text;
}
std::string nested(int depth, const std::string& open, const std::string& close, const std::string& inner) {
    std::string text;
    for (int i = 0; i < depth; ++i) { text += open; }
    text += inner;
    for (int i = 0; i < depth; ++i) { text += close; }
    return text;
}
std::string compact(const std::filesystem::path& path) { return Json::parse(slurp(path)).dump(); }
const std::string reference = (examples / "reference-conveyor.json").string();
void expect_error(const std::string& text, ErrorCode code, const std::string& message) {
    const auto result = actual(text);
    ASSERT_FALSE(result.accepted);
    EXPECT_EQ(result.code, code) << result.message;
    if (!message.empty()) { EXPECT_EQ(result.message, message); }
}
void expect_past_json_stage(const std::string& text) {
    const auto result = actual(text);
    if (!result.accepted) { EXPECT_FALSE(json_stage_message(result.message)) << result.message; }
}
}
TEST(ProjectParser, EveryExampleAndSchemaVersionStillLoads) {
    std::set<std::int64_t> minors;
    for (const auto& path : documents()) {
        SCOPED_TRACE(path.string());
        const auto text = slurp(path);
        const auto document = parse(text);
        EXPECT_EQ(serialize(parse(serialize(document))), serialize(document));
        EXPECT_EQ(serialize(load(path)), serialize(document));
        const auto json = Json::parse(text);
        EXPECT_EQ(json["format_version"]["major"], 1);
        minors.insert(json["format_version"]["minor"].get<std::int64_t>());
    }
    EXPECT_EQ(minors, (std::set<std::int64_t>{0, 1, 2, 3, 4})); // Schemas 1.0 to 1.4.
}
TEST(ProjectParser, DuplicateKeysAreRejectedAtEveryLevelIncludingAfterEscapes) {
    const auto text = compact(reference);
    const std::string duplicate = "Duplicate JSON object key";
    expect_error(replace_once(text, "\"title\":", "\"title\":\"x\",\"title\":"), ErrorCode::invalid_json, duplicate);
    expect_error(replace_once(text, "\"ticks\":", "\"ticks\":1,\"\\u0074icks\":"), ErrorCode::invalid_json, duplicate);
    expect_error(replace_once(text, "\"maximum_um\":", "\"maximum_um\":1,\"maximum\\u005fum\":"), ErrorCode::invalid_json, duplicate);
    expect_error(replace_once(text, "\"constant\":", "\"constant\":1,\"\\u0063onstant\":"), ErrorCode::invalid_json, duplicate); // Contact inside a branch.
    expect_error(replace_once(text, "\"tick\":1,", "\"tick\":1,\"tick\":1,"), ErrorCode::invalid_json, duplicate);           // Event object.
    expect_error("{\"a\":{\"b\":{\"c\":1,\"\\u0063\":2}}}", ErrorCode::invalid_json, duplicate);
    expect_error("{\"\\u00e7\":1,\"\xc3\xa7\":2}", ErrorCode::invalid_json, duplicate);   // Same key, escaped and literal UTF-8.
    expect_error("{\"\\ud83d\\ude00\":1,\"\xf0\x9f\x98\x80\":2}", ErrorCode::invalid_json, duplicate); // Surrogate pair.
    // Equal keys in different objects are not duplicates.
    expect_past_json_stage("{\"x\":{\"a\":1},\"y\":{\"a\":1},\"z\":[{\"a\":1},{\"a\":1}]}");
    expect_past_json_stage("{\"a\":1,\"A\":1,\"a \":1}");
}
TEST(ProjectParser, NestingSixtyFourIsAcceptedAndSixtyFiveIsALimit) {
    const std::string limit = "Project JSON nesting exceeds 64";
    for (const auto& [open, close] : {std::pair<std::string, std::string>{"[", "]"}, {"{\"k\":", "}"}}) {
        SCOPED_TRACE(open);
        expect_past_json_stage(nested(64, open, close, "0"));
        expect_error(nested(65, open, close, "0"), ErrorCode::limit, limit);
        expect_error(nested(66, open, close, "0"), ErrorCode::limit, limit);
    }
    // The value at depth 65 is what exceeds the limit; 65 empty containers stay within it.
    expect_past_json_stage(nested(65, "[", "]", ""));
    expect_error(nested(66, "[", "]", ""), ErrorCode::limit, limit);
    expect_error(nested(65, "[", "]", "{}"), ErrorCode::limit, limit);
    expect_error(nested(64, "[", "]", "{\"k\":1}"), ErrorCode::limit, limit); // Key at depth 65.
    // Depth counts from the root of the document, not from the first container.
    const auto text = compact(reference);
    expect_error(replace_once(text, "\"assets\":[]", "\"assets\":" + nested(64, "[", "]", "0")), ErrorCode::limit, limit);
    expect_past_json_stage(replace_once(text, "\"assets\":[]", "\"assets\":" + nested(63, "[", "]", "0")));
}
TEST(ProjectParser, IntegersAtTheBoundsAndBeyondKeepTheirErrors) {
    const auto text = compact(reference);
    const auto with_sequence = [&](const std::string& token) { return replace_once(text, "\"sequence\":0", "\"sequence\":" + token); };
    EXPECT_EQ(parse(with_sequence("9223372036854775807")).simulation.conveyor->events[0].sequence, 9223372036854775807ull);
    expect_error(with_sequence("9223372036854775808"), ErrorCode::semantic, "Project integers must not exceed INT64_MAX");
    expect_error(with_sequence("18446744073709551615"), ErrorCode::semantic, "Project integers must not exceed INT64_MAX");
    const std::string exact = "Project format requires exact integer numbers";
    expect_error(with_sequence("18446744073709551616"), ErrorCode::invalid_json, exact);  // Beyond uint64: a float token.
    expect_error(with_sequence("-9223372036854775809"), ErrorCode::invalid_json, exact);  // Beyond int64.
    expect_error(with_sequence("-9223372036854775808"), ErrorCode::schema, "");          // A valid integer, outside the schema.
    expect_error(with_sequence("-1"), ErrorCode::schema, "");
    expect_past_json_stage(with_sequence("-0"));
}
TEST(ProjectParser, FloatsAndExponentsAreRejectedEvenWhenIntegral) {
    const auto text = compact(reference);
    for (const auto* token : {"1.0", "0.5", "-0.0", "1e3", "1E3", "1e+2", "1E-2", "0e0", "12.0e1"}) {
        SCOPED_TRACE(token);
        expect_error(replace_once(text, "\"ticks\":12", std::string("\"ticks\":") + token), ErrorCode::invalid_json,
                     "Project format requires exact integer numbers");
    }
    // Inside an array and inside an event object.
    expect_error("[1,2,3.0]", ErrorCode::invalid_json, "Project format requires exact integer numbers");
    expect_error(replace_once(text, "\"tick\":1,", "\"tick\":1.0,"), ErrorCode::invalid_json, "Project format requires exact integer numbers");
}
TEST(ProjectParser, MalformedInputKeepsTheParserMessage) {
    const auto text = compact(reference);
    const auto title = text.find("Reference");
    ASSERT_NE(title, std::string::npos);
    std::vector<std::string> invalid;
    for (const auto* bytes : {"\xff", "\xc0\x80", "\xed\xa0\x80", "\xe2\x82", "\xf4\x90\x80\x80", "\x80", "\x01"}) {
        auto broken = text;
        broken.replace(title, 1, bytes);
        invalid.push_back(broken);
    }
    for (const auto* escape : {"\\ud800", "\\udc00", "\\ud800\\u0041", "\\x41", "\\u12G"}) {
        auto broken = text;
        broken.replace(title, 1, escape);
        invalid.push_back(broken);
    }
    for (const auto* suffix : {" true", "}", "]", "x", " {}", "\n1"}) { invalid.push_back(text + suffix); }
    for (const auto* text_only : {"", " ", "{", "[", "{\"a\"", "{\"a\":", "{\"a\":1", "{\"a\":1,", "[1,", "\"abc", "01", "+1", "NaN", "Infinity", "-", "1.", "tru", "{'a':1}", "{\"a\":1,}", "[1,]", "// x\n{}"}) {
        invalid.push_back(text_only);
    }
    for (std::size_t i = 0; i < invalid.size(); ++i) {
        const auto& broken = invalid[i];
        SCOPED_TRACE("case " + std::to_string(i) + ": " + broken.substr(0, 40));
        const auto expected = reference_json_stage(broken);
        ASSERT_FALSE(expected.accepted);
        const auto result = actual(broken);
        ASSERT_FALSE(result.accepted);
        EXPECT_EQ(result.code, ErrorCode::invalid_json);
        EXPECT_EQ(result.message, expected.message);
        EXPECT_EQ(result.message.rfind("[json.exception.parse_error", 0), 0u) << result.message;
    }
    // Valid UTF-8 and escapes are still accepted.
    auto accented = text;
    accented.replace(title, 1, "A\xc3\xa7\xc3\xa3o \\u00e7 \\ud83d\\ude00 ");
    EXPECT_NO_THROW(parse(accented));
}
TEST(ProjectParser, CodesAndMessagesMatchTheFormerCallbackParser) {
    std::size_t rejected = 0, accepted = 0;
    std::vector<std::string> corpus;
    for (const auto& path : documents()) {
        corpus.push_back(slurp(path));
        corpus.push_back(compact(path));
    }
    // Every prefix of two real documents: each one a different incomplete input.
    for (const auto& path : {std::filesystem::path(SIM_FIXTURES_DIR) / "project-v1.json", examples / "reference-conveyor.json"}) {
        const auto text = compact(path);
        for (std::size_t size = 0; size < text.size(); ++size) { corpus.push_back(text.substr(0, size)); }
    }
    const auto text = compact(reference);
    for (const auto* token : {"0", "-0", "1", "9223372036854775807", "9223372036854775808", "-9223372036854775808", "-9223372036854775809",
                              "18446744073709551615", "18446744073709551616", "99999999999999999999999", "1.0", "1e3", "1E-3", "-0.0",
                              "01", "+1", "1.", ".5", "NaN", "true", "null", "\"12\"", "[]", "{}"}) {
        corpus.push_back(replace_once(text, "\"ticks\":12", std::string("\"ticks\":") + token));
        corpus.push_back(replace_once(text, "\"sequence\":0", std::string("\"sequence\":") + token));
    }
    for (const auto* key : {"\"ticks\":1,\"ticks\":", "\"ticks\":1,\"\\u0074icks\":", "\"t\\u0069cks\":1,\"ticks\":", "\"ticks\":1,\"Ticks\":"}) {
        corpus.push_back(replace_once(text, "\"ticks\":", key));
    }
    for (int depth = 60; depth <= 67; ++depth) {
        for (const auto* inner : {"", "0", "{}", "{\"k\":0}"}) {
            corpus.push_back(nested(depth, "[", "]", inner));
            corpus.push_back(nested(depth, "{\"k\":", "}", inner));
            corpus.push_back(replace_once(text, "\"assets\":[]", "\"assets\":" + nested(depth - 2, "[", "]", inner)));
        }
    }
    // Errors in competition: the first one in document order must win in both parsers.
    corpus.push_back("{\"a\":1.5,\"a\":2}");
    corpus.push_back("{\"a\":1,\"a\":2.5}");
    corpus.push_back("{\"a\":1,\"a\":2,\"b\":" + nested(70, "[", "]", "0") + "}");
    corpus.push_back("{\"b\":" + nested(70, "[", "]", "1.5") + "}");
    corpus.push_back("{\"a\":1.5} x");
    corpus.push_back("{\"a\":1,\"a\":2} x");
    corpus.push_back(nested(70, "[", "]", "\xff"));
    // nlohmann ends the input at a NUL byte, so both parsers accept what follows it unread.
    // Kept as is: rejecting it now would refuse files that loaded before.
    corpus.push_back(text + std::string(1, '\0'));
    corpus.push_back(text + std::string(1, '\0') + "garbage");
    for (const auto& item : corpus) { expect_equivalent(item, rejected, accepted); }
    RecordProperty("rejected", static_cast<int>(rejected));
    RecordProperty("accepted", static_cast<int>(accepted));
    EXPECT_GT(rejected, 1000u);
    EXPECT_GT(accepted, 20u);
}
namespace {
std::string busy_document(sim::core::Tick events) {
    auto document = new_conveyor_demo("Escala");
    document.simulation.ticks = events;
    document.simulation.conveyor->events.clear();
    for (sim::core::Tick tick = 0; tick < events; ++tick) {
        document.simulation.conveyor->events.push_back({tick, tick, sim::core::ExternalTarget::command,
                                                        tick % 2 ? sim::core::DigitalState::LOW : sim::core::DigitalState::HIGH});
    }
    return serialize(document);
}
}
// Relative, not absolute: 8 times more events must cost about 8 times more, not 64. Both sizes
// are large so that a quadratic term dominates; with smaller ones the linear stages hide it.
// Coarse by design, to stay stable; tests/project_load_benchmark.cpp gives the actual times.
TEST(ProjectParser, LoadCostGrowsRoughlyLinearlyWithEvents) {
    const auto small = busy_document(2000), large = busy_document(16000);
    const auto fastest = [](const std::string& text) {
        auto best = std::chrono::steady_clock::duration::max();
        for (int run = 0; run < 2; ++run) {
            const auto begin = std::chrono::steady_clock::now();
            EXPECT_EQ(parse(text).simulation.conveyor->events.size() > 0, true);
            best = std::min(best, std::chrono::steady_clock::now() - begin);
        }
        return std::chrono::duration<double>(best).count();
    };
    (void)parse(small); // Schema validators are built on first use.
    const auto ratio = fastest(large) / fastest(small);
    RecordProperty("ratio_x1000", static_cast<int>(ratio * 1000));
    std::cout << "8x events -> " << ratio << "x time\n";
    EXPECT_LT(ratio, 16.0); // Linear is about 8; the former parser is estimated above 30 in GCC Debug.
}
