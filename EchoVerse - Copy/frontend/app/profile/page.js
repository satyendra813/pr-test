'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import ChangePasswordModal from '@/components/profile/ChangePasswordModal';
import DeleteAccountModal from '@/components/profile/DeleteAccountModal';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import { authApi } from '@/services/api';

export default function Profile() {
    const { user, isAuthenticated, loading: authLoading } = useAuth();
    const { register, handleSubmit, formState: { errors }, setValue } = useForm();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [profileImage, setProfileImage] = useState('');
    const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
    const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
    const router = useRouter();

    useEffect(() => {
        if (!authLoading && !isAuthenticated) {
            router.push('/login');
        }
    }, [isAuthenticated, authLoading, router]);

    useEffect(() => {
        if (user) {
            setValue('name', user.name || '');
            setValue('bio', user.bio || '');
            setProfileImage(user.profileImage || '');
        }
    }, [user, setValue]);

    const onSubmit = async (data) => {
        setIsSubmitting(true);
        setErrorMessage('');
        setSuccessMessage('');


        try {
            const response = await authApi.updateProfile(data);
            if (response.data.user) {
                setValue('name', response.data.user.name || '');
                setValue('bio', response.data.user.bio || '');
                setProfileImage(response.data.user.profileImage || '');
            }

            setSuccessMessage('Profile updated successfully!');
        } catch (error) {
            console.error('Error updating profile:', error);
            setErrorMessage(error.response?.data?.message || 'Failed to update profile. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleImageUpload = async (e) => {
        const file = e.target.files[0];
        if (file) {
            const imageUrl = URL.createObjectURL(file);
            setProfileImage(imageUrl);

            try {
                const response = await authApi.updateProfile({ file: file });
                if (response.data.user) {
                    setProfileImage(response.data.user.profileImage);
                    setSuccessMessage('Profile image updated successfully!');
                }
            } catch (error) {
                console.error('Error uploading image:', error);
                setErrorMessage(error.response?.data?.message || 'Failed to upload image. Please try again.');
            }
        }
    };

    if (authLoading) {
        return <LoadingSpinner />;
    }

    if (!isAuthenticated) {
        return null;
    }

    return (
        <div className="container py-5 page-transition">
            <div className="row justify-content-center">
                <div className="col-lg-8">
                    <div className="card border-0 shadow-sm">
                        <div className="card-body p-4 p-md-5">
                            <div className="text-center mb-4">
                                <h1 className="h3 mb-3">My Profile</h1>
                                <p className="text-muted">Manage your account information</p>
                            </div>

                            {successMessage && (
                                <div className="alert alert-success" role="alert">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-check-circle-fill me-2" viewBox="0 0 16 16">
                                        <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16" />
                                        <path d="m10.97 4.97-.02.022-3.473 4.425-2.093-2.094a.75.75 0 0 0-1.06 1.06L6.97 11.03a.75.75 0 0 0 1.079-.02l3.992-4.99a.75.75 0 0 0-1.071-1.05" />
                                    </svg>
                                    {successMessage}
                                </div>
                            )}

                            {errorMessage && (
                                <div className="alert alert-danger" role="alert">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-exclamation-triangle-fill me-2" viewBox="0 0 16 16">
                                        <path d="M8.982 1.566a1.13 1.13 0 0 0-1.96 0L.165 13.233c-.457.778.091 1.767.98 1.767h13.713c.889 0 1.438-.99.98-1.767zM8 5c.535 0 .954.462.9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 5.995A.905.905 0 0 1 8 5m.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2" />
                                    </svg>
                                    {errorMessage}
                                </div>
                            )}

                            <form onSubmit={handleSubmit(onSubmit)}>
                                {/* Profile Image */}
                                <div className="text-center mb-4">
                                    <div className="position-relative d-inline-block">
                                        <div
                                            className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center mx-auto mb-3"
                                            style={{
                                                width: '120px',
                                                height: '120px',
                                                fontSize: '2.5rem',
                                                backgroundImage: profileImage ? `url(${profileImage})` : 'none',
                                                backgroundSize: 'cover',
                                                backgroundPosition: 'center'
                                            }}
                                        >
                                            {!profileImage && user?.name?.charAt(0)}
                                        </div>
                                        <label
                                            htmlFor="profileImageUpload"
                                            className="btn btn-sm btn-outline-primary position-absolute bottom-0 end-0"
                                            style={{ borderRadius: '50%', width: '40px', height: '40px' }}
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-camera" viewBox="0 0 16 16">
                                                <path d="M15 12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h1.172a3 3 0 0 0 2.12-.879l.83-.828A1 1 0 0 1 6.827 3h2.344a1 1 0 0 1 .707.293l.828.828A3 3 0 0 0 12.828 5H14a1 1 0 0 1 1 1zM2 4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-1.172a2 2 0 0 1-1.414-.586l-.828-.828A2 2 0 0 0 9.172 2H6.828a2 2 0 0 0-1.414.586l-.828.828A2 2 0 0 1 3.172 4z" />
                                                <path d="M8 11a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5m0 1a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 6.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0" />
                                            </svg>
                                        </label>
                                        <input
                                            type="file"
                                            id="profileImageUpload"
                                            className="d-none"
                                            accept="image/*"
                                            onChange={handleImageUpload}
                                        />
                                    </div>
                                    <small className="text-muted">Click the camera icon to change your profile picture</small>
                                </div>

                                <div className="row">
                                    {/* Read-only fields */}
                                    <div className="col-md-6 mb-3">
                                        <label htmlFor="username" className="form-label">Username</label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            id="username"
                                            value={user?.username || ''}
                                            disabled
                                        />
                                        <div className="form-text">Username cannot be changed</div>
                                    </div>

                                    <div className="col-md-6 mb-3">
                                        <label htmlFor="email" className="form-label">Email</label>
                                        <input
                                            type="email"
                                            className="form-control"
                                            id="email"
                                            value={user?.email || ''}
                                            disabled
                                        />
                                        <div className="form-text">Email cannot be changed</div>
                                    </div>

                                    {/* Editable fields */}
                                    <div className="col-md-6 mb-3">
                                        <label htmlFor="name" className="form-label">Full Name</label>
                                        <input
                                            type="text"
                                            className={`form-control ${errors.name ? 'is-invalid' : ''}`}
                                            id="name"
                                            placeholder="Enter your full name"
                                            {...register('name', {
                                                required: 'Name is required',
                                                minLength: {
                                                    value: 2,
                                                    message: 'Name must be at least 2 characters'
                                                },
                                                maxLength: {
                                                    value: 50,
                                                    message: 'Name cannot exceed 50 characters'
                                                }
                                            })}
                                        />
                                        {errors.name && (
                                            <div className="invalid-feedback">
                                                {errors.name.message}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-md-6 mb-3">
                                        <label htmlFor="role" className="form-label">Role</label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            id="role"
                                            value={user?.role || 'user'}
                                            disabled
                                        />
                                        <div className="form-text">Role is assigned by administrators</div>
                                    </div>

                                    <div className="col-12 mb-4">
                                        <label htmlFor="bio" className="form-label">Bio</label>
                                        <textarea
                                            className={`form-control ${errors.bio ? 'is-invalid' : ''}`}
                                            id="bio"
                                            rows="4"
                                            placeholder="Tell us about yourself..."
                                            {...register('bio', {
                                                maxLength: {
                                                    value: 500,
                                                    message: 'Bio cannot exceed 500 characters'
                                                }
                                            })}
                                        ></textarea>
                                        {errors.bio && (
                                            <div className="invalid-feedback">
                                                {errors.bio.message}
                                            </div>
                                        )}
                                        <div className="form-text">Maximum 500 characters</div>
                                    </div>
                                </div>

                                <div className="d-flex justify-content-between">
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        onClick={() => router.push('/dashboard')}
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-arrow-left me-2" viewBox="0 0 16 16">
                                            <path fillRule="evenodd" d="M15 8a.5.5 0 0 0-.5-.5H2.707l3.147-3.146a.5.5 0 1 0-.708-.708l-4 4a.5.5 0 0 0 0 .708l4 4a.5.5 0 0 0 .708-.708L2.707 8.5H14.5A.5.5 0 0 0 15 8" />
                                        </svg>
                                        Back to Dashboard
                                    </button>

                                    <button
                                        type="submit"
                                        className="btn btn-primary px-4"
                                        disabled={isSubmitting}
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <span className="spinner-border spinner-border-sm me-2\" role="status\" aria-hidden="true"></span>
                                                Saving...
                                            </>
                                        ) : (
                                            <>
                                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-check-lg me-2" viewBox="0 0 16 16">
                                                    <path d="M12.736 3.97a.733.733 0 0 1 1.047 0c.286.289.29.756.01 1.05L7.88 12.01a.733.733 0 0 1-1.065.02L3.217 8.384a.757.757 0 0 1 0-1.06.733.733 0 0 1 1.047 0l3.052 3.093 5.4-6.425z" />
                                                </svg>
                                                Save Changes
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>

                            {/* Account Actions */}
                            <hr className="my-5" />

                            <div className="row">
                                <div className="col-md-6">
                                    <h5 className="mb-3">Account Security</h5>
                                    <button
                                        className="btn btn-outline-warning w-100 mb-2"
                                        onClick={() => setShowChangePasswordModal(true)}
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-key me-2" viewBox="0 0 16 16">
                                            <path d="M0 8a4 4 0 0 1 7.465-2H14a.5.5 0 0 1 .354.146l1.5 1.5a.5.5 0 0 1 0 .708l-1.5 1.5a.5.5 0 0 1-.708 0L13 9.207l-.646.647a.5.5 0 0 1-.708 0L11 9.207l-.646.647a.5.5 0 0 1-.708 0L9 9.207l-.646.647A.5.5 0 0 1 8 10h-.535A4 4 0 0 1 0 8m4-3a3 3 0 1 0 2.712 4.285A.5.5 0 0 1 7.163 9h.63l.853-.854a.5.5 0 0 1 .708 0l.646.647.646-.647a.5.5 0 0 1 .708 0l.646.647.646-.647a.5.5 0 0 1 .708 0l.646.647.793-.793-1-1h-6.63a.5.5 0 0 1-.451-.285A3 3 0 0 0 4 5" />
                                            <path d="M4 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0" />
                                        </svg>
                                        Change Password
                                    </button>
                                </div>

                                <div className="col-md-6">
                                    <h5 className="mb-3">Account Actions</h5>
                                    <button
                                        className="btn btn-outline-danger w-100"
                                        onClick={() => setShowDeleteAccountModal(true)}
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-exclamation-triangl me-2" viewBox="0 0 16 16">
                                            <path d="M8.982 1.566a1.13 1.13 0 0 0-1.96 0L.165 13.233c-.457.778.091 1.767.98 1.767h13.713c.889 0 1.438-.99.98-1.767zM8 5c.535 0 .954.462.9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 5.995A.905.905 0 0 1 8 5m.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2" />
                                        </svg>
                                        Delete Account
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            {/* Modals */}
            <ChangePasswordModal
                show={showChangePasswordModal}
                onHide={() => setShowChangePasswordModal(false)}
            />

            <DeleteAccountModal
                show={showDeleteAccountModal}
                onHide={() => setShowDeleteAccountModal(false)}
            />
        </div>
    );
}