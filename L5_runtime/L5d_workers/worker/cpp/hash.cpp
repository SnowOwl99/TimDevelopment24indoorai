/*
 * C++ extension for fast hashing operations.
 * 
 * Provides SHA-256 hashing for employee and office IDs
 * for privacy-preserving analytics.
 */

#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include <string>
#include <sstream>
#include <iomanip>
#include <openssl/sha.h>

namespace py = pybind11;

/**
 * Generate SHA-256 hash for employee ID.
 * 
 * @param employee_id Employee ID string
 * @return SHA-256 hash as hex string
 */
std::string generate_employee_hash(const std::string& employee_id) {
    std::string input = "employee:" + employee_id;
    unsigned char hash[SHA256_DIGEST_LENGTH];
    SHA256_CTX sha256;
    SHA256_Init(&sha256);
    SHA256_Update(&sha256, input.c_str(), input.length());
    SHA256_Final(hash, &sha256);
    
    std::stringstream ss;
    for (int i = 0; i < SHA256_DIGEST_LENGTH; i++) {
        ss << std::hex << std::setw(2) << std::setfill('0') << (int)hash[i];
    }
    return ss.str();
}

/**
 * Generate SHA-256 hash for office ID.
 * 
 * @param office_id Office ID string
 * @return SHA-256 hash as hex string
 */
std::string generate_office_hash(const std::string& office_id) {
    std::string input = "office:" + office_id;
    unsigned char hash[SHA256_DIGEST_LENGTH];
    SHA256_CTX sha256;
    SHA256_Init(&sha256);
    SHA256_Update(&sha256, input.c_str(), input.length());
    SHA256_Final(hash, &sha256);
    
    std::stringstream ss;
    for (int i = 0; i < SHA256_DIGEST_LENGTH; i++) {
        ss << std::hex << std::setw(2) << std::setfill('0') << (int)hash[i];
    }
    return ss.str();
}

PYBIND11_MODULE(hash, m) {
    m.doc() = "Fast hashing operations for workforce data";
    
    m.def("generate_employee_hash", &generate_employee_hash,
          "Generate SHA-256 hash for employee ID",
          py::arg("employee_id"));
    
    m.def("generate_office_hash", &generate_office_hash,
          "Generate SHA-256 hash for office ID",
          py::arg("office_id"));
}

