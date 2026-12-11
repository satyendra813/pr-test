import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import DashboardScreen from '../screens/Dashboard/DashboardScreen';
import ProfileScreen from '../screens/Profile/ProfileScreen';
import { View, Text } from 'react-native';
import { Home, FileText, Brain, Award, User } from 'lucide-react-native';
import { colors } from '../constants/colors';
import NotesNavigator from './NotesNavigator';
import FlashcardsNavigator from './FlashcardsNavigator';
import QuizNavigator from './QuizNavigator';

const Tab = createBottomTabNavigator();



const MainTabNavigator = () => {
    return (
        <Tab.Navigator
            screenOptions={{
                headerShown: false,
                tabBarActiveTintColor: colors.primary,
                tabBarInactiveTintColor: colors.secondary,
                tabBarStyle: {
                    borderTopWidth: 1,
                    borderTopColor: '#f0f0f0',
                    height: 60,
                    paddingBottom: 8,
                    paddingTop: 8,
                },
            }}
        >
            <Tab.Screen
                name="DashboardTab"
                component={DashboardScreen}
                options={{
                    tabBarLabel: 'Home',
                    tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
                }}
            />
            <Tab.Screen
                name="NotesTab"
                component={NotesNavigator}
                options={{
                    tabBarLabel: 'Notes',
                    tabBarIcon: ({ color, size }) => <FileText size={size} color={color} />,
                }}
            />
            <Tab.Screen
                name="FlashcardsTab"
                component={FlashcardsNavigator}
                options={{
                    tabBarLabel: 'Flashcards',
                    tabBarIcon: ({ color, size }) => <Brain size={size} color={color} />,
                }}
            />
            <Tab.Screen
                name="QuizTab"
                component={QuizNavigator}
                options={{
                    tabBarLabel: 'Quiz',
                    tabBarIcon: ({ color, size }) => <Award size={size} color={color} />,
                }}
            />
            <Tab.Screen
                name="ProfileTab"
                component={ProfileScreen}
                options={{
                    tabBarLabel: 'Profile',
                    tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
                }}
            />
        </Tab.Navigator>
    );
};

export default MainTabNavigator;
