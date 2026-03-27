"""
Setup script for C++ extensions.
"""

from pybind11.setup_helpers import Pybind11Extension, build_ext
from setuptools import setup, Extension
import pybind11

ext_modules = [
    Pybind11Extension(
        "worker.cpp.hash",
        sources=["worker/cpp/hash.cpp"],
        include_dirs=[
            pybind11.get_include(),
        ],
        libraries=["crypto"],  # OpenSSL for SHA-256
        language="c++",
        cxx_std=17,
    ),
]

setup(
    name="l5d-workers-cpp",
    ext_modules=ext_modules,
    cmdclass={"build_ext": build_ext},
    zip_safe=False,
)

