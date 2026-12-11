import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator } from 'react-native';
import { colors } from '../../constants/colors';

const CustomButton = ({
    title,
    onPress,
    variant = 'primary',
    loading = false,
    disabled = false,
    className = ''
}) => {
    const baseStyle = "w-full rounded-xl p-4 items-center justify-center shadow-sm";
    const variants = {
        primary: "bg-primary",
        secondary: "bg-gray-200",
        outline: "bg-transparent border border-primary",
        danger: "bg-danger",
    };

    const textVariants = {
        primary: "text-white",
        secondary: "text-gray-800",
        outline: "text-primary",
        danger: "text-white",
    };

    return (
        <TouchableOpacity
            className={`${baseStyle} ${variants[variant]} ${disabled ? 'opacity-50' : ''} ${className}`}
            onPress={onPress}
            disabled={disabled || loading}
        >
            {loading ? (
                <ActivityIndicator color={variant === 'outline' || variant === 'secondary' ? colors.primary : 'white'} />
            ) : (
                <Text className={`font-bold text-lg ${textVariants[variant]}`}>{title}</Text>
            )}
        </TouchableOpacity>
    );
};

export default CustomButton;
