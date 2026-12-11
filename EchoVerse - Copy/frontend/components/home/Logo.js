import React from 'react'
import { Radio, Sparkles } from 'lucide-react';
export default function Logo({ size = 'sm' }) {
    const iconSizes = {
        sm: 16,
        md: 24,
        lg: 32
    };

    const sparklesSizes = {
        sm: 12,
        md: 16,
        lg: 20
    };

    return (
        <div className={`d-inline-flex align-items-center logo-${size}`}>
            {/* Logo Icon */}
            <div className="logo-icon">
                {/* Background gradient circle */}
                <div className="logo-gradient-bg"></div>

                {/* Inner circle with glass effect */}
                <div className="logo-glass-effect"></div>

                {/* Radio wave icon */}
                <Radio
                    size={iconSizes[size]}
                    className="position-relative text-white"
                    style={{ zIndex: 10, filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.1))' }}
                />

                {/* Floating sparkles */}
                <Sparkles
                    size={sparklesSizes[size]}
                    className="logo-sparkle logo-sparkle-1"
                />
                <Sparkles
                    size={sparklesSizes[size] * 0.7}
                    className="logo-sparkle logo-sparkle-2"
                />
            </div>
        </div>
    )
}