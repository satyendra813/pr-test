import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import FlashcardsListScreen from '../screens/Flashcards/FlashcardsListScreen';
import StudyScreen from '../screens/Flashcards/StudyScreen';
import CreateDeckScreen from '../screens/Flashcards/CreateDeckScreen';
import GenerateFlashcardsScreen from '../screens/Flashcards/GenerateFlashcardsScreen';
import AddCardScreen from '../screens/Flashcards/AddCardScreen';

const Stack = createStackNavigator();

const FlashcardsNavigator = () => {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="FlashcardsList" component={FlashcardsListScreen} />
            <Stack.Screen name="Study" component={StudyScreen} />
            <Stack.Screen
                name="CreateDeck"
                component={CreateDeckScreen}
                options={{ presentation: 'modal' }}
            />
            <Stack.Screen name="GenerateFlashcards" component={GenerateFlashcardsScreen} />
            <Stack.Screen name="AddCard" component={AddCardScreen} />
        </Stack.Navigator>
    );
};

export default FlashcardsNavigator;


