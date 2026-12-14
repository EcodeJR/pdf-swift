import ToolHeader from '../../components/ToolHeader';
import DownloadButton from '../../components/DownloadButton';
import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import FileUploader from '../../components/FileUploader';
import VideoAdModal from '../../components/VideoAdModal';
import { conversionAPI } from '../../services/api';
import { FiDownload, FiLoader } from 'react-icons/fi';
import ToolContentSection from '../../components/ToolContentSection';

const CompressPdf = () => {
  const { user } = useAuth();
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [convertedFile, setConvertedFile] = useState(null);
  const [showAdModal, setShowAdModal] = useState(false);
  const [compressionLevel, setCompressionLevel] = useState(null);

  const handleConvert = async () => {
    if (selectedFiles.length === 0) {
      toast.error('Please select a PDF to compress');
      return;
    }

    if (!compressionLevel) {
      toast.error('Please select a compression level');
      return;
    }

    setLoading(true);
    const formData = new FormData();
    formData.append('file', selectedFiles[0]);
    formData.append('storageType', 'temporary');
    formData.append('compressionLevel', compressionLevel);

    try {
      const data = await conversionAPI.convertFile('compress-pdf', formData);
      setConvertedFile(data);

      if (!user || !user.isPremium) {
        setShowAdModal(true);
      } else {
        toast.success(`Compression complete! Reduced by ${data.reductionPercent}%`);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Compression failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tool-workspace min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-12">
        <ToolHeader path="/compress-pdf" />

        <fieldset disabled={loading} aria-busy={loading} aria-label="Document options" className="workspace-panel min-w-0 bg-white rounded-lg shadow-lg p-8">
          <FileUploader
            disabled={loading}
            onFilesSelect={(files) => {
              setSelectedFiles(files);
              setConvertedFile(null);
              setCompressionLevel(null); // Reset selection on new file
            }}
            acceptedFiles={{ 'application/pdf': ['.pdf'] }}
            maxFiles={1}
            maxSize={user?.isPremium ? 50 * 1024 * 1024 : 10 * 1024 * 1024}
            selectedFiles={selectedFiles}
            onRemoveFile={(i) => {
              setSelectedFiles([]);
              setConvertedFile(null);
              setCompressionLevel(null);
            }}
          />

          {selectedFiles.length > 0 && (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
              <button type="button" aria-pressed={compressionLevel === 'basic'} disabled={loading}
                onClick={() => {setCompressionLevel('basic');setConvertedFile(null);}}
                className={`text-left cursor-pointer p-6 rounded-lg border-2 transition-all ${compressionLevel === 'basic'
                  ? 'border-primary-600 bg-primary-50'
                  : 'border-gray-200 hover:border-primary-300'
                  }`}
              >
                <h3 className="text-lg font-bold text-gray-900 mb-2">Basic Compression</h3>
                <p className="text-gray-600 text-sm">
                  Best for documents with text. Maintains high quality and text selectability. The reduction depends on the document.
                </p>
              </button>

              <button type="button" aria-pressed={compressionLevel === 'strong'} disabled={loading}
                onClick={() => {setCompressionLevel('strong');setConvertedFile(null);}}
                className={`text-left cursor-pointer p-6 rounded-lg border-2 transition-all ${compressionLevel === 'strong'
                  ? 'border-primary-600 bg-primary-50'
                  : 'border-gray-200 hover:border-primary-300'
                  }`}
              >
                <h3 className="text-lg font-bold text-gray-900 mb-2">Strong Compression</h3>
                <p className="text-gray-600 text-sm">
                  Optimizes image-heavy documents while retaining selectable text. Preview the result before sharing. Image quality may change, so check the finished file.
                </p>
              </button>
            </div>
          )}

          <button
            onClick={handleConvert}
            disabled={loading || selectedFiles.length === 0 || !compressionLevel}
            className="w-full mt-6 py-4 bg-primary-600 text-white rounded-lg font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center transition-colors"
          >
            {loading ? (
              <>
                <FiLoader className="animate-spin mr-2" />
                Compressing...
              </>
            ) : (
              'Compress PDF'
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
                Reduced by {convertedFile.reductionPercent}%
                ({(convertedFile.originalSize / 1024).toFixed(0)}KB → {(convertedFile.compressedSize / 1024).toFixed(0)}KB)
              </p>
            </div>
          )}
        </fieldset>

        {/* Rich SEO Content */}
        <ToolContentSection
          title="Compress PDF File Size Online"
          content={{
            introduction: [
              "Is your PDF too large to email or upload to a website portal? Our PDF Compressor significantly reduces file size without compromising readability. We use smart compression algorithms to optimize images and fonts.",
              "Whether you have a 50MB marketing brochure or a scanned contract that needs to be under 2MB, our tool analyzes your file and removes unnecessary data overhead, making it light and easy to share."
            ],
            benefits: [
              "Reduces file size by up to 80%",
              "Maintains visual quality for reading",
              "Optimizes images and font subsets",
              "Fast processing in the cloud",
              "Secure handling of confidential docs",
              "Compatible with all email providers"
            ],
            howToSteps: [
              "Upload your large PDF file.",
              "Choose Basic or Strong compression.",
              "Click 'Compress PDF'.",
              "Our engine optimizes the file structure.",
              "Download your smaller, lighter PDF."
            ],
            faqs: [
              {
                question: "How much will my file size be reduced?",
                answer: "Compression ratios vary depending on the content. Text-heavy files see moderate reduction, while image-heavy files (scans, brochures) can often be reduced by 50-80%."
              },
              {
                question: "Will readability be affected?",
                answer: "Our default compression setting balances quality and size. Text remains sharp, while images are optimized to a standard suitable for screen viewing and email."
              },
              {
                question: "Why is my PDF so big?",
                answer: "PDFs often contain high-resolution images, full font sets, and hidden metadata. Our compressor strips away this invisible weight without changing the visible content."
              }
            ]
          }}
        />
      </div>

      {showAdModal && convertedFile && (
        <VideoAdModal
          isOpen={showAdModal}
          onClose={() => setShowAdModal(false)}
          onAdComplete={() => toast.success('Compression complete!')}
          downloadUrl={convertedFile.downloadUrl}
          fileName={convertedFile.fileName}
        />
      )}
    </div>
  );
};

export default CompressPdf;
