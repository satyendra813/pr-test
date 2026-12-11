import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Image, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { User, Mail, Lock, LogOut, Edit2, Save, X, Bell, Moon, Clock } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { useAuth } from '../../context/AuthContext';
import { getProfile, updateProfile, changePassword } from '../../services/profileService';
import CustomInput from '../../components/common/CustomInput';
import CustomButton from '../../components/common/CustomButton';

const ProfileScreen = ({ navigation }) => {
    const { user, logout, setUser } = useAuth();
    const [loading, setLoading] = useState(true);
    const [isEditing, setIsEditing] = useState(false);
    const [isChangingPassword, setIsChangingPassword] = useState(false);

    // Profile Form State
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');

    // Password Form State
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [preferences, setPreferences] = useState({
        emailNotifications: true,
        studyReminders: false,
        darkMode: false,
    });

    const togglePreference = (key) => {
        setPreferences(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const [saving, setSaving] = useState(false);

    useEffect(() => {
        fetchProfile();
    }, []);

    const fetchProfile = async () => {
        try {
            const data = await getProfile();
            setName(data.name);
            setEmail(data.email);
        } catch (error) {
            console.error('Error fetching profile:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleUpdateProfile = async () => {
        if (!name.trim()) {
            Alert.alert('Error', 'Name cannot be empty');
            return;
        }

        setSaving(true);
        try {
            const updatedUser = await updateProfile({ name });
            setUser(updatedUser);
            setIsEditing(false);
            Alert.alert('Success', 'Profile updated successfully');
        } catch (error) {
            console.error('Error updating profile:', error);
            Alert.alert('Error', 'Failed to update profile');
        } finally {
            setSaving(false);
        }
    };

    const handleChangePassword = async () => {
        if (!currentPassword || !newPassword || !confirmPassword) {
            Alert.alert('Error', 'Please fill in all password fields');
            return;
        }

        if (newPassword !== confirmPassword) {
            Alert.alert('Error', 'New passwords do not match');
            return;
        }

        setSaving(true);
        try {
            await changePassword({ currentPassword, newPassword });
            setIsChangingPassword(false);
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            Alert.alert('Success', 'Password changed successfully');
        } catch (error) {
            console.error('Error changing password:', error);
            Alert.alert('Error', 'Failed to change password');
        } finally {
            setSaving(false);
        }
    };

    const handleLogout = () => {
        Alert.alert(
            'Logout',
            'Are you sure you want to logout?',
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Logout', style: 'destructive', onPress: logout },
            ]
        );
    };

    if (loading) {
        return (
            <View className="flex-1 justify-center items-center bg-white">
                <ActivityIndicator size="large" color={colors.primary} />
            </View>
        );
    }

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <ScrollView className="flex-1 p-6">
                <View className="items-center mb-8">
                    <View className="w-24 h-24 bg-primary rounded-full items-center justify-center mb-4">
                        <Text className="text-4xl text-white font-bold">
                            {name ? name.charAt(0).toUpperCase() : '?'}
                        </Text>
                    </View>
                    <Text className="text-2xl font-bold text-gray-900">{name}</Text>
                    <Text className="text-gray-500">{email}</Text>
                </View>

                {/* Profile Details Section */}
                <View className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
                    <View className="flex-row justify-between items-center mb-4">
                        <Text className="text-lg font-bold text-gray-900">Personal Info</Text>
                        {!isEditing ? (
                            <TouchableOpacity onPress={() => setIsEditing(true)}>
                                <Edit2 size={20} color={colors.primary} />
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity onPress={() => setIsEditing(false)}>
                                <X size={20} color={colors.secondary} />
                            </TouchableOpacity>
                        )}
                    </View>

                    {isEditing ? (
                        <View>
                            <CustomInput
                                label="Name"
                                value={name}
                                onChangeText={setName}
                                icon={<User size={20} color={colors.secondary} />}
                            />
                            <CustomButton
                                title="Save Changes"
                                onPress={handleUpdateProfile}
                                loading={saving}
                                className="mt-2"
                            />
                        </View>
                    ) : (
                        <View className="space-y-4">
                            <View className="flex-row items-center">
                                <User size={20} color={colors.secondary} />
                                <Text className="ml-3 text-gray-700 text-lg">{name}</Text>
                            </View>
                            <View className="flex-row items-center mt-4">
                                <Mail size={20} color={colors.secondary} />
                                <Text className="ml-3 text-gray-700 text-lg">{email}</Text>
                            </View>
                        </View>
                    )}
                </View>

                {/* Password Section */}
                <View className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
                    <View className="flex-row justify-between items-center mb-4">
                        <Text className="text-lg font-bold text-gray-900">Security</Text>
                        {!isChangingPassword ? (
                            <TouchableOpacity onPress={() => setIsChangingPassword(true)}>
                                <Lock size={20} color={colors.primary} />
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity onPress={() => setIsChangingPassword(false)}>
                                <X size={20} color={colors.secondary} />
                            </TouchableOpacity>
                        )}
                    </View>

                    {isChangingPassword && (
                        <View>
                            <CustomInput
                                label="Current Password"
                                value={currentPassword}
                                onChangeText={setCurrentPassword}
                                secureTextEntry
                                icon={<Lock size={20} color={colors.secondary} />}
                            />
                            <CustomInput
                                label="New Password"
                                value={newPassword}
                                onChangeText={setNewPassword}
                                secureTextEntry
                                icon={<Lock size={20} color={colors.secondary} />}
                            />
                            <CustomInput
                                label="Confirm New Password"
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                secureTextEntry
                                icon={<Lock size={20} color={colors.secondary} />}
                            />
                            <CustomButton
                                title="Update Password"
                                onPress={handleChangePassword}
                                loading={saving}
                                className="mt-2"
                            />
                        </View>
                    )}

                    {!isChangingPassword && (
                        <Text className="text-gray-500">
                            Tap the lock icon to change your password.
                        </Text>
                    )}
                </View>

                {/* Preferences Section */}
                <View className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
                    <Text className="text-lg font-bold text-gray-900 mb-4">Preferences</Text>

                    <View className="flex-row justify-between items-center mb-4">
                        <View className="flex-row items-center">
                            <Bell size={20} color={colors.secondary} />
                            <Text className="ml-3 text-gray-700 text-lg">Email Notifications</Text>
                        </View>
                        <Switch
                            value={preferences.emailNotifications}
                            onValueChange={() => togglePreference('emailNotifications')}
                            trackColor={{ false: '#d1d5db', true: colors.primary }}
                            thumbColor={preferences.emailNotifications ? '#fff' : '#f4f3f4'}
                        />
                    </View>

                    <View className="flex-row justify-between items-center mb-4">
                        <View className="flex-row items-center">
                            <Clock size={20} color={colors.secondary} />
                            <Text className="ml-3 text-gray-700 text-lg">Study Reminders</Text>
                        </View>
                        <Switch
                            value={preferences.studyReminders}
                            onValueChange={() => togglePreference('studyReminders')}
                            trackColor={{ false: '#d1d5db', true: colors.primary }}
                            thumbColor={preferences.studyReminders ? '#fff' : '#f4f3f4'}
                        />
                    </View>

                    <View className="flex-row justify-between items-center">
                        <View className="flex-row items-center">
                            <Moon size={20} color={colors.secondary} />
                            <Text className="ml-3 text-gray-700 text-lg">Dark Mode</Text>
                        </View>
                        <Switch
                            value={preferences.darkMode}
                            onValueChange={() => togglePreference('darkMode')}
                            trackColor={{ false: '#d1d5db', true: colors.primary }}
                            thumbColor={preferences.darkMode ? '#fff' : '#f4f3f4'}
                        />
                    </View>
                </View>

                <TouchableOpacity
                    onPress={handleLogout}
                    className="bg-red-50 p-4 rounded-xl flex-row justify-center items-center mb-8"
                >
                    <LogOut size={20} color={colors.danger} />
                    <Text className="ml-2 font-bold text-danger">Logout</Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

export default ProfileScreen;
