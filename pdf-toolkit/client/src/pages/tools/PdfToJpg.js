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

const PdfToJpg = () => {
  const { user } = useAuth();
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [convertedFiles, setConvertedFiles] = useState(null);
  const [showAdModal, setShowAdModal] = useState(false);

  const handleConvert = async () => {
    if (!selectedFile) {
      toast.error('Please select a PDF file');
      return;
    }

    setLoading(true);
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('storageType', 'temporary');

    try {
      const data = await conversionAPI.convertFile('pdf-to-jpg', formData);
      setConvertedFiles(data);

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
    <div className="tool-workspace min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-12">
        <ToolHeader path="/pdf-to-jpg" />

        <fieldset disabled={loading} aria-busy={loading} aria-label="Document options" className="workspace-panel min-w-0 bg-white rounded-lg shadow-lg p-8">
          <FileUploader
            disabled={loading}
            acceptedFiles={{ 'application/pdf': ['.pdf'] }}
            onFilesSelect={(files) => {setSelectedFile(files[0]);setConvertedFiles(null);}}
            selectedFiles={selectedFile?[selectedFile]:[]}
            onRemoveFile={()=>{setSelectedFile(null);setConvertedFiles(null);}}
            maxFiles={1}
            maxSize={user?.isPremium ? 50 * 1024 * 1024 : 10 * 1024 * 1024}
          />

          {selectedFile && <div className="mt-6">
                <button
                  onClick={handleConvert}
                  disabled={loading}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 flex items-center space-x-2"
                >
                  {loading ? (
                    <>
                      <FiLoader className="animate-spin" />
                      <span>Converting...</span>
                    </>
                  ) : (
                    <span>Convert to JPG</span>
                  )}
                </button>
          </div>}

          {convertedFiles && <section className="mt-6 rounded-xl border border-green-200 bg-green-50 p-5" aria-label="Converted images"><h2 className="font-semibold">Your images are ready</h2><p className="text-sm text-gray-600 mt-2 mb-4">Download each page separately.</p><div className="space-y-2">{(convertedFiles.allImages?.length?convertedFiles.allImages:[convertedFiles.downloadUrl]).map((url,index)=><div className="flex items-center justify-between gap-3 bg-white p-3 rounded-lg" key={url}><span className="text-sm">Page {index+1}</span><DownloadButton url={url} fileName={selectedFile.name.replace(/\.pdf$/i,'')+'-page-'+(index+1)+'.jpg'} className="btn-secondary text-sm py-2 px-3"><FiDownload /> Download page {index+1}</DownloadButton></div>)}</div></section>}

        </fieldset>

        {/* Rich SEO Content */}
        <ToolContentSection
          title="Convert PDF to JPG Images High Quality"
          content={{
            introduction: [
              "Need to turn a PDF page into an image for social media, a presentation, or a website? Our PDF to JPG converter transforms each page of your document into a high-resolution image file.",
              "Unlike screenshots which lose quality, our tool renders the PDF pages at high DPI (Dots Per Inch) to ensure text remains crisp and images stay sharp. Documents are subject to the upload and page limits."
            ],
            benefits: [
              "High-resolution image output",
              "Converts every page to a separate image",
              "Maintains color accuracy",
              "Download each page separately",
              "Instant processing in the cloud",
              "Privacy guaranteed with auto-deletion"
            ],
            howToSteps: [
              "Select the PDF file you want to convert.",
              "Check that you selected the correct PDF.",
              "Click 'Convert to JPG'.",
              "We process each page into a high-quality image.",
              "Download the JPG images you need."
            ],
            faqs: [
              {
                question: "What is the quality of the converted images?",
                answer: "We render images at high resolution, suitable for printing or professional use. Text will remain legible and clear."
              },
              {
                question: "Can I convert just one page?",
                answer: "Currently, our tool converts the entire document. You can easily select the specific image files you need from the results list."
              },
              {
                question: "Are the images compatible with Instagram?",
                answer: "Yes, the output files are standard JPGs, which are compatible with Instagram, Facebook, LinkedIn, and all major web platforms."
              }
            ]
          }}
        />

        {/* Features */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="font-semibold text-gray-900 mb-2">High Quality</h3>
            <p className="text-sm text-gray-600">
              Converts each PDF page to a high-resolution JPG image
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="font-semibold text-gray-900 mb-2">All Pages</h3>
            <p className="text-sm text-gray-600">
              Converts all pages in your PDF to separate image files
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="font-semibold text-gray-900 mb-2">Secure</h3>
            <p className="text-sm text-gray-600">
              Files are automatically deleted after 1 hour for your privacy
            </p>
          </div>
        </div>
      </div>

      {showAdModal && convertedFiles && (
        <VideoAdModal
          isOpen={showAdModal}
          onClose={() => setShowAdModal(false)}
          onAdComplete={() => toast.success('Conversion complete!')}
          downloadUrl={convertedFiles.downloadUrl}
          fileName={convertedFiles.fileName}
        />
      )}
    </div>
  );
};

export default PdfToJpg;
