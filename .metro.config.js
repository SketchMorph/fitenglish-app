// 👇 Metro가 server 폴더는 무시하게 설정
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname)];
config.resolver.blacklistRE = /server\/.*/;

module.exports = config;
