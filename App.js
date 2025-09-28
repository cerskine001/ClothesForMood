// File: App.js
// Last Updated: 2025-09-12
// Change Notes: Wrap root in GestureHandlerRootView so pinch/double-tap gestures work reliably.


import { envProbe } from './src/debug/envProbe';
envProbe('Startup');


import 'react-native-gesture-handler';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

// Context
import { MoodProvider } from './src/mood/moodState';

// Screens
import ClosetScreen from './src/screens/ClosetScreen';
import AddGarmentScreen from './src/screens/AddGarmentScreen';
import RecommendScreen from './src/screens/RecommendScreen';
import StyleRulesScreen from './src/screens/StyleRulesScreen';
import CapsuleScreen from './src/screens/CapsuleScreen';
import HistoryScreen from './src/screens/HistoryScreen';

const Tab = createBottomTabNavigator();

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <NavigationContainer>
        <MoodProvider>
          <Tab.Navigator
            screenOptions={({ route }) => ({
              headerShown: false,
              tabBarIcon: ({ focused, color, size }) => {
                let iconName;
                if (route.name === 'Closet') {
                  iconName = focused ? 'shirt' : 'shirt-outline';
                } else if (route.name === 'Add Garment') {
                  iconName = focused ? 'add-circle' : 'add-circle-outline';
                } else if (route.name === 'Recommend') {
                  iconName = focused ? 'sparkles' : 'sparkles-outline';
                } else if (route.name === 'Style Rules') {
                  iconName = focused ? 'construct' : 'construct-outline';
                } else if (route.name === 'Capsule') {
                  iconName = focused ? 'briefcase' : 'briefcase-outline';
                } else if (route.name === 'History') {
                  iconName = focused ? 'time' : 'time-outline';
                }
                return <Ionicons name={iconName} size={size} color={color} />;
              },
              tabBarActiveTintColor: '#2a9d8f',
              tabBarInactiveTintColor: 'gray',
              tabBarHideOnKeyboard: true,
            })}
          >
            <Tab.Screen name="Closet" component={ClosetScreen} />
            <Tab.Screen name="Add Garment" component={AddGarmentScreen} />
            <Tab.Screen name="Recommend" component={RecommendScreen} />
            <Tab.Screen name="Style Rules" component={StyleRulesScreen} options={{ headerShown: true }} />
            <Tab.Screen name="Capsule" component={CapsuleScreen} />
            <Tab.Screen name="History" component={HistoryScreen} options={{ title: 'History' }} />
          </Tab.Navigator>
        </MoodProvider>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}
