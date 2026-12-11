import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import QuizListScreen from '../screens/Quiz/QuizListScreen';
import QuizTakeScreen from '../screens/Quiz/QuizTakeScreen';
import QuizResultScreen from '../screens/Quiz/QuizResultScreen';
import GenerateQuizScreen from '../screens/Quiz/GenerateQuizScreen';
import QuizExplanationScreen from '../screens/Quiz/QuizExplanationScreen';

const Stack = createStackNavigator();

const QuizNavigator = () => {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="QuizList" component={QuizListScreen} />
            <Stack.Screen name="QuizTake" component={QuizTakeScreen} />
            <Stack.Screen name="QuizResult" component={QuizResultScreen} />
            <Stack.Screen name="GenerateQuiz" component={GenerateQuizScreen} />
            <Stack.Screen name="QuizExplanation" component={QuizExplanationScreen} />
        </Stack.Navigator>
    );
};

export default QuizNavigator;


