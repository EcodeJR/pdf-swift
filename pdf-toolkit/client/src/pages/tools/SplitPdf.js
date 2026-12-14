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

const SplitPdf = () => {
  const { user } = useAuth();
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [pageRange, setPageRange] = useState('');
  const [loading, setLoading] = useState(false);
  const [convertedFile, setConvertedFile] = useState(null);
  const [showAdModal, setShowAdModal] = useState(false);

  const handleConvert = async () => {
    if (selectedFiles.length === 0) {
      toast.error('Please select a PDF file');
      return;
    }

    if (!pageRange) {
      toast.error('Please specify page range (e.g., "1-3" or "1,3,5")');
      return;
    }

    setLoading(true);
    const formData = new FormData();
    formData.append('file', selectedFiles[0]);
    formData.append('pageRange', pageRange);
    formData.append('storageType', 'temporary');

    try {
      const data = await conversionAPI.convertFile('split-pdf', formData);
      setConvertedFile(data);

      if (!user || !user.isPremium) {
        setShowAdModal(true);
      } else {
        toast.success('PDF split successfully!');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Split failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tool-workspace min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-12">
        <ToolHeader path="/split-pdf" />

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

          <div className="mt-6">
            <label htmlFor="splitpdf-field-1" className="block text-sm font-medium text-gray-700 mb-2">
              Page Range (e.g., "1-3" or "1,3,5")
            </label>
            <input id="splitpdf-field-1"
              type="text"
              value={pageRange}
              onChange={(e) => {setPageRange(e.target.value);setConvertedFile(null);}}
              placeholder="1-3"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <button
            onClick={handleConvert}
            disabled={loading || selectedFiles.length === 0}
            className="w-full mt-6 py-4 bg-primary-600 text-white rounded-lg font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center"
          >
            {loading ? (
              <>
                <FiLoader className="animate-spin mr-2" />
                Splitting...
              </>
            ) : (
              'Split PDF'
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
            title="Split PDF Online - Extract Pages"
            content={{
              introduction: [
                "Need to extract specific pages from a large PDF document? Our PDF Splitter gives you complete control. You can extract a single page or combine selected pages into a new PDF.",
                "This tool is perfect for extracting a single invoice from a monthly statement, removing unwanted cover pages, or breaking down a large ebook into chapters."
              ],
              benefits: [
                "Extract specific page ranges (e.g., 1-5, 8, 11-13)",
                "Keep your selected pages together",
                "Choose individual pages or ranges",
                "Fast and secure cloud processing",
                "Zero quality loss",
                "Free to use without registration"
              ],
              howToSteps: [
                "Upload the PDF you want to split.",
                "Enter the page numbers or ranges you want to extract.",
                "Check your page range, for example 1-3, 5.",
                "Click 'Split PDF' to process.",
                "Download the PDF containing your selected pages."
              ],
              faqs: [
                {
                  question: "Can I extract non-consecutive pages?",
                  answer: "Yes! You can enter specific pages separated by commas (e.g., '1, 5, 10') or ranges (e.g., '1-5, 8-10') to get exactly what you need."
                },
                {
                  question: "Will the quality of the pages change?",
                  answer: "No. Our tool extracts the pages exactly as they are in the original document without re-compressing them, so the quality remains identical."
                },
                {
                  question: "Is there a page limit?",
                  answer: "Documents are subject to the upload and page limits. The uploader shows your current size limit."
                }
              ]
            }}
          />
      </div>

      {showAdModal && convertedFile && (
        <VideoAdModal
          isOpen={showAdModal}
          onClose={() => setShowAdModal(false)}
          onAdComplete={() => toast.success('Split complete!')}
          downloadUrl={convertedFile.downloadUrl}
          fileName={convertedFile.fileName}
        />
      )}

    </div>
  );
};

export default SplitPdf;
