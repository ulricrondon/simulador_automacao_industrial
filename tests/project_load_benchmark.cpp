// Diagnostic benchmark, deliberately outside CTest: prints parse() times by number of events.
// Usage: sim_project_load_benchmark [events...]   (default 3000 9000 20000)
#include "sim/project/document.hpp"
#include "sim/core/conveyor.hpp"
#include <algorithm>
#include <chrono>
#include <iostream>
#include <string>
#include <vector>

int main(int argc, char** argv) {
    std::vector<sim::core::Tick> sizes;
    for (int i = 1; i < argc; ++i) { sizes.push_back(std::stoull(argv[i])); }
    if (sizes.empty()) { sizes = {3000, 9000, 20000}; }
    for (const auto events : sizes) {
        auto document = sim::project::new_conveyor_demo("Benchmark");
        document.simulation.ticks = events;
        document.simulation.conveyor->events.clear();
        for (sim::core::Tick tick = 0; tick < events; ++tick) {
            document.simulation.conveyor->events.push_back({tick, tick, sim::core::ExternalTarget::command,
                                                            tick % 2 ? sim::core::DigitalState::LOW : sim::core::DigitalState::HIGH});
        }
        const auto text = sim::project::serialize(document);
        double best = 1e300;
        for (int run = 0; run < 3; ++run) {
            const auto begin = std::chrono::steady_clock::now();
            const auto parsed = sim::project::parse(text);
            best = std::min(best, std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - begin).count());
            (void)parsed;
        }
        std::cout << "events=" << events << " bytes=" << text.size() << " parse_min_of_3_ms=" << best << "\n";
    }
    return 0;
}
