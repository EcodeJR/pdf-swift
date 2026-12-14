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

const JpgToPdf = () => {
  const { user } = useAuth();
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [convertedFile, setConvertedFile] = useState(null);
  const [showAdModal, setShowAdModal] = useState(false);

  const handleConvert = async () => {
    if (selectedFiles.length === 0) {
      toast.error('Please select images to convert');
      return;
    }

    setLoading(true);
    const formData = new FormData();
    selectedFiles.forEach(file => formData.append('files', file));
    formData.append('storageType', 'temporary');

    try {
      const data = await conversionAPI.convertFile('jpg-to-pdf', formData);
      setConvertedFile(data);

      if (!user || !user.isPremium) {
        setShowAdModal(true);
      } else {
        toast.success('Conversion complete!');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Conversion failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tool-workspace relative min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-12">
        <ToolHeader path="/jpg-to-pdf" />

        <fieldset disabled={loading} aria-busy={loading} aria-label="Document options" className="workspace-panel min-w-0 bg-white rounded-lg shadow-lg p-8">
          <FileUploader
            disabled={loading}
            appendFiles
            onReorderFile={(from,to)=>{const next=[...selectedFiles];const [file]=next.splice(from,1);next.splice(to,0,file);setSelectedFiles(next);setConvertedFile(null);}}
            onFilesSelect={(files) => {setSelectedFiles(files);setConvertedFile(null);}}
            acceptedFiles={{ 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'] }}
            maxFiles={user?.isPremium ? 20 : 10}
            maxSize={user?.isPremium ? 50 * 1024 * 1024 : 10 * 1024 * 1024}
            selectedFiles={selectedFiles}
            onRemoveFile={(i) => {setSelectedFiles(selectedFiles.filter((_, idx) => idx !== i));setConvertedFile(null);}}
          />

          {selectedFiles.length>1&&<p className="text-xs text-gray-500 mt-4">Files are processed in the order shown. Use the arrows to rearrange them.</p>}
          <button
            onClick={handleConvert}
            disabled={loading || selectedFiles.length === 0}
            className="w-full mt-6 py-4 bg-primary-600 text-white rounded-lg font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center"
          >
            {loading ? (
              <>
                <FiLoader className="animate-spin mr-2" />
                Converting...
              </>
            ) : (
              'Convert to PDF'
            )}
          </button>

          {convertedFile && (
            <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-lg flex flex-wrap gap-4 items-center justify-between">
              <p className="font-medium text-gray-900">{convertedFile.fileName}</p>
              <DownloadButton url={convertedFile.downloadUrl} fileName={convertedFile.fileName}
                className="px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 flex items-center"
              >
                <FiDownload className="mr-2" />
                Download
              </DownloadButton>
            </div>
          )}
        </fieldset>

        {/* Rich SEO Content */}
        <ToolContentSection
          title="Convert JPG to PDF - Combine Images"
          content={{
            introduction: [
              "Have a collection of photos or scanned documents that you need to combine into a single file? Our JPG to PDF converter allows you to merge multiple image files into one professional PDF document.",
              "Whether it's a portfolio of your design work, a series of scanned receipts for an expense report, or photos of your handwritten notes, our tool organizes them into a clean, shareable PDF format in seconds."
            ],
            benefits: [
              "Combines multiple images into one PDF",
              "Supports JPG, PNG, and JPEG formats",
              "Fits images onto PDF pages",
              "Adjusts page size automatically",
              "Reorder images with the arrow controls",
              "Instant download, no watermarks"
            ],
            howToSteps: [
              "Upload your image files (JPG/PNG).",
              "Use the arrows to rearrange the image order.",
              "Check the image order before converting.",
              "Click 'Convert to PDF'.",
              "Download your single, combined PDF document."
            ],
            faqs: [
              {
                question: "Can I convert PNG files too?",
                answer: "Yes! Our tool supports JPG, JPEG, and PNG image formats. You can even mix different formats in the same conversion batch."
              },
              {
                question: "Is there a limit to how many images I can add?",
                answer: "Free users can combine multiple images up to a total file size of 10MB. Premium users can process significantly larger batches with priority processing."
              },
              {
                question: "How do I change the order of images?",
                answer: "Before hitting 'Convert', you can simply drag the uploaded image thumbnails into your desired sequence."
              }
            ]
          }}
        />
      </div>

      {showAdModal && convertedFile && (
        <VideoAdModal
          isOpen={showAdModal}
          onClose={() => setShowAdModal(false)}
          onAdComplete={() => toast.success('Conversion complete!')}
          downloadUrl={convertedFile.downloadUrl}
          fileName={convertedFile.fileName}
        />
      )}
    </div>
  );
};

export default JpgToPdf;
