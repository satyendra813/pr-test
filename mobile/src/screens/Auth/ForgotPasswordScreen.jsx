import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CustomInput from '../../components/common/CustomInput';
import CustomButton from '../../components/common/CustomButton';
import api from '../../services/api';

const ForgotPasswordScreen = ({ navigation }) => {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);

    const handleReset = async () => {
        if (!email) {
            Alert.alert('Error', 'Please enter your email address');
            return;
        }

        setLoading(true);
        try {
            await api.post('/auth/forgot-password', { email });
            Alert.alert('Success', 'Password reset link sent to your email');
            navigation.goBack();
        } catch (error) {
            console.error(error);
            Alert.alert('Error', error.response?.data?.message || 'Failed to send reset link');
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-white">
            <ScrollView contentContainerClassName="flex-grow justify-center p-6">
                <View className="items-center mb-8">
                    <Text className="text-3xl font-bold text-primary mb-2">Forgot Password</Text>
                    <Text className="text-gray-500 text-center px-4">
                        Enter your email address and we'll send you a link to reset your password.
                    </Text>
                </View>

                <View>
                    <CustomInput
                        label="Email"
                        placeholder="Enter your email"
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                    />

                    <CustomButton
                        title="Send Reset Link"
                        onPress={handleReset}
                        loading={loading}
                        className="mt-4"
                    />

                    <TouchableOpacity
                        className="items-center mt-6"
                        onPress={() => navigation.goBack()}
                    >
                        <Text className="text-gray-500">Back to Login</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

export default ForgotPasswordScreen;
