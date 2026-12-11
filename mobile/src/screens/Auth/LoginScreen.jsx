import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { SafeAreaView } from 'react-native-safe-area-context';
import CustomInput from '../../components/common/CustomInput';
import CustomButton from '../../components/common/CustomButton';
import api from '../../services/api';

const LoginScreen = ({ navigation }) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useAuth();

    const handleLogin = async () => {
        if (!email || !password) {
            Alert.alert('Error', 'Please fill in all fields');
            return;
        }

        setLoading(true);
        try {
            const response = await api.post('/auth/login', { email, password });
            const { user, token } = response.data;
            login(user, token);
        } catch (error) {
            console.error(error);
            Alert.alert('Login Failed', error.response?.data?.message || 'Invalid credentials');
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-white">
            <ScrollView contentContainerClassName="flex-grow justify-center p-6">
                <View className="items-center mb-8">
                    <Text className="text-3xl font-bold text-primary mb-2">Welcome Back</Text>
                    <Text className="text-gray-500">Sign in to continue to FlashMind</Text>
                </View>

                <View>
                    <CustomInput
                        label="Email"
                        placeholder="Enter your email"
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                    />

                    <View>
                        <CustomInput
                            label="Password"
                            placeholder="Enter your password"
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                        />
                        <TouchableOpacity
                            className="items-end -mt-2 mb-4"
                            onPress={() => navigation.navigate('ForgotPassword')}
                        >
                            <Text className="text-primary font-medium">Forgot Password?</Text>
                        </TouchableOpacity>
                    </View>

                    <CustomButton
                        title="Sign In"
                        onPress={handleLogin}
                        loading={loading}
                        className="mt-2"
                    />

                    <View className="flex-row justify-center mt-6">
                        <Text className="text-gray-500">Don't have an account? </Text>
                        <TouchableOpacity onPress={() => navigation.navigate('Register')}>
                            <Text className="text-primary font-bold">Sign Up</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

export default LoginScreen;
