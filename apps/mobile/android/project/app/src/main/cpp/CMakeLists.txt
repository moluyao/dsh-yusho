cmake_minimum_required(VERSION 3.22.1)
project(shoalnode)

# 预编译的 Node 24（fogtape/nodejs-mobile），放在 jniLibs 里随 App 一起装
set(NODE_DIR ${CMAKE_SOURCE_DIR}/../jniLibs/${ANDROID_ABI})
add_library(libnode SHARED IMPORTED)
set_target_properties(libnode PROPERTIES IMPORTED_LOCATION ${NODE_DIR}/libnode.so)

add_library(shoalnode SHARED native-lib.cpp)
target_include_directories(shoalnode PRIVATE ${CMAKE_SOURCE_DIR}/include/node)
find_library(log-lib log)
target_link_libraries(shoalnode libnode ${log-lib})
