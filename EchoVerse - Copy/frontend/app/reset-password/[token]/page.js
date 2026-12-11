'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { authApi } from '@/services/api';

export default function ResetPassword() {
    const { register, handleSubmit, formState: { errors }, watch } = useForm();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [tokenValid, setTokenValid] = useState(null);
    const router = useRouter();
    const params = useParams();
    const token = params.token;

    const password = watch('password', '');

    useEffect(() => {
        // Verify token validity when component mounts
        const verifyToken = async () => {
            try {
                // TODO: Implement token verification API call
                const response = await authApi.verifyResetToken(token);

                if (response.data) {
                    setTokenValid(true);
                }

            } catch (error) {
                console.error('Token verification error:', error);
                setTokenValid(false);
                setErrorMessage('This password reset link is invalid or has expired.');
            }
        };

        if (token) {
            verifyToken();
        }
    }, [token]);

    const onSubmit = async (data) => {
        setIsSubmitting(true);
        setErrorMessage('');
        setSuccessMessage('');

        try {
            // TODO: Implement reset password API call
            const response = await authApi.resetPassword({
                token: token,
                password: data.password
            });

            setSuccessMessage('Your password has been reset successfully!');

            setTimeout(() => {
                router.push('/login');
            }, 2000);
        } catch (error) {
            console.error('Reset password error:', error);
            setErrorMessage(
                error.response?.data?.error || 'Failed to reset password. Please try again.'
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    if (tokenValid === null) {
        return (
            <div className="container py-5">
                <div className="row justify-content-center">
                    <div className="col-md-6 col-lg-5">
                        <div className="text-center">
                            <div className="spinner-border text-primary mb-3" role="status">
                                <span className="visually-hidden">Loading...</span>
                            </div>
                            <p className="text-muted">Verifying reset link...</p>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (tokenValid === false) {
        return (
            <div className="container py-5 page-transition">
                <div className="row justify-content-center">
                    <div className="col-md-6 col-lg-5">
                        <div className="auth-form bg-body text-center">
                            <div className="mb-4">
                                <i className="bi bi-exclamation-triangle-fill text-danger" style={{ fontSize: '3rem' }}></i>
                            </div>
                            <h1 className="h3 mb-3">Invalid Reset Link</h1>
                            <p className="text-muted mb-4">
                                This password reset link is invalid or has expired. Please request a new one.
                            </p>

                            <div className="d-grid gap-2">
                                <Link href="/forgot-password" className="btn btn-primary">
                                    Request New Reset Link
                                </Link>
                                <Link href="/login" className="btn btn-outline-secondary">
                                    Back to Login
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="container py-5 page-transition">
            <div className="row justify-content-center">
                <div className="col-md-6 col-lg-5">
                    <div className="auth-form bg-body">
                        <div className="text-center mb-4">
                            <div className="mb-3">
                                <i className="bi bi-shield-lock-fill text-success" style={{ fontSize: '3rem' }}></i>
                            </div>
                            <h1 className="h3 mb-3">Reset Your Password</h1>
                            <p className="text-muted">
                                Enter your new password below to complete the reset process.
                            </p>
                        </div>

                        {successMessage && (
                            <div className="alert alert-success" role="alert">
                                <i className="bi bi-check-circle-fill me-2"></i>
                                {successMessage}
                                <div className="mt-2 small">
                                    Redirecting to login page...
                                </div>
                            </div>
                        )}

                        {errorMessage && (
                            <div className="alert alert-danger" role="alert">
                                <i className="bi bi-exclamation-triangle-fill me-2"></i>
                                {errorMessage}
                            </div>
                        )}

                        {!successMessage && (
                            <form onSubmit={handleSubmit(onSubmit)}>
                                <div className="mb-3">
                                    <label htmlFor="password" className="form-label">New Password</label>
                                    <input
                                        type="password"
                                        className={`form-control ${errors.password ? 'is-invalid' : ''}`}
                                        id="password"
                                        placeholder="Enter your new password"
                                        {...register('password', {
                                            required: 'Password is required',
                                            minLength: {
                                                value: 6,
                                                message: 'Password must be at least 6 characters'
                                            },
                                            pattern: {
                                                value: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
                                                message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number'
                                            }
                                        })}
                                    />
                                    {errors.password && (
                                        <div className="invalid-feedback">
                                            {errors.password.message}
                                        </div>
                                    )}
                                    <div className="form-text">
                                        Password must be at least 6 characters with uppercase, lowercase, and number
                                    </div>
                                </div>

                                <div className="mb-4">
                                    <label htmlFor="confirmPassword" className="form-label">Confirm New Password</label>
                                    <input
                                        type="password"
                                        className={`form-control ${errors.confirmPassword ? 'is-invalid' : ''}`}
                                        id="confirmPassword"
                                        placeholder="Confirm your new password"
                                        {...register('confirmPassword', {
                                            required: 'Please confirm your password',
                                            validate: value =>
                                                value === password || 'Passwords do not match'
                                        })}
                                    />
                                    {errors.confirmPassword && (
                                        <div className="invalid-feedback">
                                            {errors.confirmPassword.message}
                                        </div>
                                    )}
                                </div>

                                <button
                                    type="submit"
                                    className="btn btn-primary w-100 mb-4"
                                    disabled={isSubmitting}
                                >
                                    {isSubmitting ? (
                                        <>
                                            <span className="spinner-border spinner-border-sm me-2\" role="status\" aria-hidden="true"></span>
                                            Resetting Password...
                                        </>
                                    ) : (
                                        <>
                                            <i className="bi bi-check-lg me-2"></i>
                                            Reset Password
                                        </>
                                    )}
                                </button>

                                <div className="text-center">
                                    <Link href="/login" className="text-decoration-none">
                                        <i className="bi bi-arrow-left me-2"></i>
                                        Back to Login
                                    </Link>
                                </div>
                            </form>
                        )}

                        <hr className="my-4" />

                        <div className="alert alert-info">
                            <i className="bi bi-info-circle me-2"></i>
                            <strong>Security tip:</strong> Choose a strong password that you don't use elsewhere.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}