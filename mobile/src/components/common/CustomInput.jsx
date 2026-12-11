import React from 'react';
import { View, Text, TextInput, TouchableOpacity } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { colors } from '../../constants/colors';

const CustomInput = ({
    label,
    value,
    onChangeText,
    placeholder,
    secureTextEntry,
    error,
    keyboardType = 'default',
    autoCapitalize = 'none',
    className = ''
}) => {
    const [isPasswordVisible, setIsPasswordVisible] = React.useState(false);
    const isPassword = secureTextEntry;

    return (
        <View className={`mb-4 ${className}`}>
            {label && <Text className="text-gray-700 mb-1 font-medium">{label}</Text>}
            <View className="relative">
                <TextInput
                    className={`w-full bg-gray-50 border ${error ? 'border-red-500' : 'border-gray-200'} rounded-xl p-4 text-gray-800 ${isPassword ? 'pr-12' : ''}`}
                    placeholder={placeholder}
                    value={value}
                    onChangeText={onChangeText}
                    secureTextEntry={isPassword && !isPasswordVisible}
                    keyboardType={keyboardType}
                    autoCapitalize={autoCapitalize}
                    placeholderTextColor="#9ca3af"
                />
                {isPassword && (
                    <TouchableOpacity
                        className="absolute right-4 top-4"
                        onPress={() => setIsPasswordVisible(!isPasswordVisible)}
                    >
                        {isPasswordVisible ? (
                            <EyeOff size={20} color={colors.secondary} />
                        ) : (
                            <Eye size={20} color={colors.secondary} />
                        )}
                    </TouchableOpacity>
                )}
            </View>
            {error && <Text className="text-red-500 text-sm mt-1">{error}</Text>}
        </View>
    );
};

export default CustomInput;
