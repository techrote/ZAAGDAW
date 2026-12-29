#pragma once

// Desktop-only I/O for the real firmware request parser.
#include <cassert>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>

inline uint32_t clockMs = 0;
inline uint32_t millis() { return clockMs; }

struct TestSerial {
    std::string input, output;
    size_t cursor = 0;
    size_t available() const { return input.size() - cursor; }
    int read() { return static_cast<unsigned char>(input.at(cursor++)); }

    template<class... Args>
    void printf(const char* format, Args... args) {
        char buf[2048];
        const int n = std::snprintf(buf, sizeof buf, format, args...);
        assert(n >= 0 && static_cast<size_t>(n) < sizeof buf);
        output.append(buf, n);
    }
};

inline TestSerial Serial;
