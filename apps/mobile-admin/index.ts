// Order matters: configure chat-core for React Native before any screen (or query) runs,
// then hand over to Expo Router (screens in src/app).
import "./src/setup";
import "expo-router/entry";
