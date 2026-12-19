import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

const LoadingPage = ({ onComplete }) => {
    const [isExiting, setIsExiting] = useState(false);
    const reducedMotion = useReducedMotion();

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        // Keep the original entrance, then reveal the already mounted app.
        const timer = setTimeout(() => {
            setIsExiting(true);
        }, reducedMotion ? 100 : 1500);

        return () => {
            clearTimeout(timer);
            document.body.style.overflow = previousOverflow;
        };
    }, [reducedMotion]);

    return (
        <div className="fixed inset-0 z-[9999] overflow-hidden" role="status" aria-label="Loading PDF Swift" data-testid="loading-page">
            {/* Left Panel - Slides left on exit */}
            <motion.div
                initial={{ x: 0 }}
                animate={{ x: isExiting ? '-100%' : 0 }}
                transition={{
                    duration: reducedMotion ? 0 : 0.8,
                    ease: [0.68, -0.55, 0.265, 1.55],
                    delay: reducedMotion ? 0 : 0.3
                }}
                className="absolute top-0 left-0 w-1/2 h-full bg-gradient-to-br from-primary-600 to-primary-800"
            />

            {/* Right Panel - Slides right on exit */}
            <motion.div
                initial={{ x: 0 }}
                animate={{ x: isExiting ? '100%' : 0 }}
                transition={{
                    duration: reducedMotion ? 0 : 0.8,
                    ease: [0.68, -0.55, 0.265, 1.55],
                    delay: reducedMotion ? 0 : 0.3
                }}
                onAnimationComplete={() => { if (isExiting) onComplete?.(); }}
                className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-br from-primary to-primary-800"
            />

            {/* Content - Centered, fades out before split */}
            <AnimatePresence>
                {!isExiting && (
                    <motion.div
                        initial={{ opacity: reducedMotion ? 1 : 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: reducedMotion ? 0 : 0.3 }}
                        className="absolute inset-0 flex items-center justify-center"
                        style={{ zIndex: 10 }}
                    >
                        <div className="text-center">
                            {/* Logo */}
                            <motion.div
                                initial={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : -20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.6, ease: 'easeOut' }}
                                className="mb-8"
                            >
                                <img src={`${process.env.PUBLIC_URL}/favicon.svg`} alt="" width="96" height="96" className="mx-auto mb-6 rounded-2xl bg-secondary-50" />
                                <div className="text-6xl md:text-7xl font-black text-secondary-50 tracking-wide">
                                    PDF
                                </div>
                                <motion.div
                                    initial={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.6, delay: 0.2, ease: 'easeOut' }}
                                    className="text-6xl md:text-7xl font-black text-white tracking-wide"
                                >
                                    SWIFT
                                </motion.div>
                            </motion.div>

                            {/* Spinner */}
                            <div className="relative w-20 h-20 mx-auto">
                                {/* Outer Ring - Pulse */}
                                <motion.div
                                    animate={reducedMotion ? {} : {
                                        scale: [1, 1.1, 1],
                                        opacity: [1, 0.5, 1]
                                    }}
                                    transition={{
                                        duration: 2,
                                        repeat: Infinity,
                                        ease: 'easeInOut'
                                    }}
                                    className="absolute inset-0 rounded-full border-4 border-secondary-200/20"
                                />

                                {/* Spinning Circle */}
                                <motion.div
                                    animate={reducedMotion ? {} : { rotate: 360 }}
                                    transition={{
                                        duration: 1,
                                        repeat: Infinity,
                                        ease: 'linear'
                                    }}
                                    className="absolute top-2 left-2 w-16 h-16 rounded-full border-4 border-transparent border-t-secondary-50 border-r-secondary-50"
                                />
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default LoadingPage;
