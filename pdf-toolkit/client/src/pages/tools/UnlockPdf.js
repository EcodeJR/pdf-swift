import ToolHeader from '../../components/ToolHeader';
import DownloadButton from '../../components/DownloadButton';
import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import FileUploader from '../../components/FileUploader';
import VideoAdModal from '../../components/VideoAdModal';
import { conversionAPI } from '../../services/api';
import { FiDownload, FiLoader, FiUnlock } from 'react-icons/fi';
import ToolContentSection from '../../components/ToolContentSection';

const UnlockPdf = () => {
    const { user } = useAuth();
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [convertedFile, setConvertedFile] = useState(null);
    const [showAdModal, setShowAdModal] = useState(false);

    const handleUnlock = async () => {
        if (selectedFiles.length === 0) {
            toast.error('Please select a PDF to unlock');
            return;
        }

        if (!password) {
            toast.error('Please enter the password');
            return;
        }

        setLoading(true);
        const formData = new FormData();
        formData.append('file', selectedFiles[0]);
        formData.append('password', password);
        formData.append('storageType', 'temporary');

        try {
            const data = await conversionAPI.convertFile('unlock-pdf', formData);
            setConvertedFile(data);

            if (!user || !user.isPremium) {
                setShowAdModal(true);
            } else {
                toast.success('PDF unlocked successfully!');
            }
        } catch (error) {
            toast.error(error.response?.data?.message || 'Unlock failed. Check your password.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="tool-workspace min-h-screen bg-gray-50">
            <div className="max-w-4xl mx-auto px-4 py-12">
                <ToolHeader path="/unlock-pdf" />

                <fieldset disabled={loading} aria-busy={loading} aria-label="Document options" className="workspace-panel min-w-0 bg-white rounded-lg shadow-lg p-8">
                    <FileUploader
            disabled={loading}
                        onFilesSelect={(files) => {setSelectedFiles(files);setConvertedFile(null);}}
                        acceptedFiles={{ 'application/pdf': ['.pdf'] }}
                        maxFiles={1}
                        maxSize={user?.isPremium ? 50 * 1024 * 1024 : 10 * 1024 * 1024}
                        selectedFiles={selectedFiles}
                        onRemoveFile={(i) => {setSelectedFiles([]);setConvertedFile(null);}}
                    />

                    {selectedFiles.length > 0 && (
                        <div className="mt-6 max-w-md mx-auto">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Enter Password
                            </label>
                            <div className="relative">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                    <FiUnlock className="text-gray-400" />
                                </div>
                                <input
                                    type="password"
                                    aria-label="Document password"
                                    autoComplete="off"
                                    value={password}
                                    onChange={(e) => {setPassword(e.target.value);setConvertedFile(null);}}
                                    className="pl-10 block w-full border-gray-300 rounded-md shadow-sm focus:ring-primary-500 focus:border-primary-500 sm:text-sm p-2 border"
                                    placeholder="Password"
                                />
                            </div>
                        </div>
                    )}

                    <button
                        onClick={handleUnlock}
                        disabled={loading || selectedFiles.length === 0 || !password}
                        className="w-full mt-6 py-4 bg-primary-600 text-white rounded-lg font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center transition-colors"
                    >
                        {loading ? (
                            <>
                                <FiLoader className="animate-spin mr-2" />
                                Unlocking...
                            </>
                        ) : (
                            'Unlock PDF'
                        )}
                    </button>

                    {convertedFile && (
                        <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-lg">
                            <div className="flex items-center justify-between mb-2">
                                <p className="font-medium text-gray-900">{convertedFile.fileName}</p>
                                <DownloadButton url={convertedFile.downloadUrl} fileName={convertedFile.fileName}
                                    className="px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 flex items-center"
                                >
                                    <FiDownload className="mr-2" />
                                    Download
                                </DownloadButton>
                            </div>
                            <p className="text-sm text-gray-600">
                                PDF unlocked! You can now open it without a password.
                            </p>
                        </div>
                    )}
                </fieldset>

                {/* Rich SEO Content */}
                <ToolContentSection
                    title="Unlock PDF - Remove Password"
                    content={{
                        introduction: [
                            "Forgot the password to an old PDF, or tired of typing it in every time you open a frequently used document? Our Unlock PDF tool removes password security, giving you unrestricted access to your file.",
                            "Note: You must know the password initially to remove it, or use this tool on files with weak owner-restrictions (like printing bans) that can sometimes be bypassed."
                        ],
                        benefits: [
                            "Removes 'Open' passwords",
                            "Removes printing/copying restrictions",
                            "Creates a new, unsecured copy",
                            "Fast server-side decryption",
                            "Secure and private",
                            "Instant download"
                        ],
                        howToSteps: [
                            "Upload the password-protected PDF.",
                            "If prompted, enter the current password to verify ownership.",
                            "Click 'Unlock PDF'.",
                            "Our engine strips the security layer.",
                            "Download your new, password-free PDF."
                        ],
                        faqs: [
                            {
                                question: "Can you crack a password I verified?",
                                answer: "For legal reasons, our tool primarily works to remove passwords you already know (for convenience) or to remove 'Owner' restrictions (like printing blocks). We do not brute-force strong user passwords."
                            },
                            {
                                question: "Is it safe to upload locked files?",
                                answer: "Yes. All uploads are encrypted via SSL. We do not store your file or the password after the process is complete."
                            },
                            {
                                question: "Why did unlocking fail?",
                                answer: "If the file has very strong AES-256 encryption and you do not provide the correct password, it cannot be unlocked. This is a security feature of the PDF format itself."
                            }
                        ]
                    }}
                />
            </div>

            {showAdModal && convertedFile && (
                <VideoAdModal
                    isOpen={showAdModal}
                    onClose={() => setShowAdModal(false)}
                    onAdComplete={() => toast.success('Unlock complete!')}
                    downloadUrl={convertedFile.downloadUrl}
                    fileName={convertedFile.fileName}
                />
            )}
        </div>
    );
};

export default UnlockPdf;
