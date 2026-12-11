import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import NotesListScreen from '../screens/Notes/NotesListScreen';
import NoteDetailScreen from '../screens/Notes/NoteDetailScreen';
import CreateNoteScreen from '../screens/Notes/CreateNoteScreen';

const Stack = createStackNavigator();

const NotesNavigator = () => {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="NotesList" component={NotesListScreen} />
            <Stack.Screen name="NoteDetail" component={NoteDetailScreen} />
            <Stack.Screen name="CreateNote" component={CreateNoteScreen} />
        </Stack.Navigator>
    );
};

export default NotesNavigator;
