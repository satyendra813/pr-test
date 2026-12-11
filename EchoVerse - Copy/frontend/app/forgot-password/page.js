'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { authApi } from '@/services/api';

export default function ForgotPassword() {
    const { register, handleSubmit, formState: { errors } } = useForm();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');
    const [errorMessage, setErrorMessage] = useState('');

    const onSubmit = async (data) => {
        setIsSubmitting(true);
        setErrorMessage('');
        setSuccessMessage('');

        try {
            const response = await authApi.forgotPassword(data.email);

            setSuccessMessage(
                'If an account with that email exists, we\'ve sent you a password reset link. Please check your email.'
            );
        } catch (error) {
            console.error('Forgot password error:', error);
            setErrorMessage(
                error.response?.data?.error || 'An error occurred. Please try again later.'
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="container py-5 page-transition">
            <div className="row justify-content-center">
                <div className="col-md-6 col-lg-5">
                    <div className="auth-form bg-body">
                        <div className="text-center mb-4">
                            <div className="mb-3">
                                <i className="bi bi-key-fill text-primary" style={{ fontSize: '3rem' }}></i>
                            </div>
                            <h1 className="h3 mb-3">Forgot Password?</h1>
                            <p className="text-muted">
                                No worries! Enter your email address and we'll send you a link to reset your password.
                            </p>
                        </div>

                        {successMessage && (
                            <div className="alert alert-success" role="alert">
                                <i className="bi bi-check-circle-fill me-2"></i>
                                {successMessage}
                            </div>
                        )}

                        {errorMessage && (
                            <div className="alert alert-danger" role="alert">
                                <i className="bi bi-exclamation-triangle-fill me-2"></i>
                                {errorMessage}
                            </div>
                        )}

                        <form onSubmit={handleSubmit(onSubmit)}>
                            <div className="mb-4">
                                <label htmlFor="email" className="form-label">Email Address</label>
                                <input
                                    type="email"
                                    className={`form-control ${errors.email ? 'is-invalid' : ''}`}
                                    id="email"
                                    placeholder="Enter your email address"
                                    {...register('email', {
                                        required: 'Email is required',
                                        pattern: {
                                            value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                                            message: 'Invalid email address'
                                        }
                                    })}
                                />
                                {errors.email && (
                                    <div className="invalid-feedback">
                                        {errors.email.message}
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
                                        Sending Reset Link...
                                    </>
                                ) : (
                                    <>
                                        <i className="bi bi-envelope me-2"></i>
                                        Send Reset Link
                                    </>
                                )}
                            </button>

                            <div className="text-center">
                                <p className="mb-3">
                                    Remember your password?{' '}
                                    <Link href="/login" className="text-decoration-none">
                                        Back to Login
                                    </Link>
                                </p>

                                <p className="small text-muted">
                                    Don't have an account?{' '}
                                    <Link href="/register" className="text-decoration-none">
                                        Create one here
                                    </Link>
                                </p>
                            </div>
                        </form>

                        <hr className="my-4" />

                        <div className="alert alert-info">
                            <i className="bi bi-info-circle me-2"></i>
                            <strong>Note:</strong> If you don't receive an email within a few minutes, please check your spam folder or try again.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}