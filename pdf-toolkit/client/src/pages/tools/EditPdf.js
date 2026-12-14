import React, { useState, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import PdfEditorCanvas from '../../components/PdfEditorCanvas';
import FlowPdfEditor from '../../components/FlowPdfEditor';
import VideoAdModal from '../../components/VideoAdModal';
import api from '../../services/api';
import { logEvent } from '../../services/analytics';
import { FiUpload, FiEdit3, FiCheckCircle } from 'react-icons/fi';
import {latestDraft,deleteDraft} from '../../services/editorDrafts';
import {fetchDownload,downloadFile} from '../../services/downloads';
import {useCapabilities} from '../../context/CapabilitiesContext';
import PdfPreview from '../../components/PdfPreview';
import ToolContentSection from '../../components/ToolContentSection';

const EditPdf = () => {
  const { user } = useAuth();
  const capabilities=useCapabilities();
  const [recoverable,setRecoverable]=useState(null);
  const [preview,setPreview]=useState(null);
  const [storageType,setStorageType]=useState('temporary');
  const [editorMode,setEditorMode]=useState('page');
  useEffect(()=>{setRecoverable(null);latestDraft().then(setRecoverable).catch(()=>{});},[user?.id,user?._id]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [showEditor, setShowEditor] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [showAdModal, setShowAdModal] = useState(false);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: {
      'application/pdf': ['.pdf']
    },
    maxFiles: 1,
    maxSize:(user?.isPremium?capabilities.premium:capabilities.free).maxFileBytes,
    onDropRejected:()=>toast.error('Please choose a PDF within your upload limit'),
    onDrop: (acceptedFiles) => {
      if (acceptedFiles.length > 0) {
        setSelectedFile(acceptedFiles[0]);
        setResult(null);
      }
    }
  });

  const handleStartEditing = () => {
    if (!selectedFile) {
      toast.error('Please select a PDF file first');
      return;
    }
    setShowEditor(true);
  };

  const handleSaveEdits = async (editorData) => {
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('canvasData', JSON.stringify(editorData));
      formData.append('storageType',storageType);

      const response = await api.post('/convert/edit-pdf', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      setResult(response.data);
      setShowEditor(false);

      // Show ad for free users
      if (!user || !user.isPremium) {
        setShowAdModal(true);
      } else {
        toast.success('PDF edited successfully!');
      }

      // Track successful edit event
      logEvent('Tool Usage', 'Edit PDF Success', selectedFile.name);
    } catch (error) {
      console.error('Edit error:', error);
      const message=error.response?.data?.message || 'Failed to edit PDF';
      toast.error(message);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    try { await downloadFile(result.downloadUrl,result.fileName); } catch(error){toast.error(error.message);}
  };
  const handlePreview = async () => {
    try { setPreview(await fetchDownload(result.downloadUrl,result.fileName)); } catch(error){toast.error(error.message);}
  };

  const handleReset = () => {
    setSelectedFile(null);
    setResult(null);
    setShowEditor(false);
  };

  return (
    <div className="min-h-screen bg-gray-50 py-6 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-6 sm:mb-8">
          <div className="flex items-center justify-center mb-4">
            <FiEdit3 className="text-4xl sm:text-5xl text-blue-600" />
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-2">Edit PDF</h1>
          <p className="text-base sm:text-lg text-gray-600">
            Edit text, add images and shapes, and preview your exported PDF
          </p>
        </div>

        {/* Main Content */}
        <div className="bg-white rounded-lg shadow-lg p-4 sm:p-8">
          {!result ? (
            <>
              {recoverable && <div className="mb-6 rounded-lg bg-blue-50 p-4"><p>A saved editing draft is available on this device.</p><div className="mt-2 flex gap-3"><button className="btn-primary" onClick={()=>{setSelectedFile(recoverable.file);setEditorMode(recoverable.mode==='flow'?'flow':'page');setShowEditor(true);setRecoverable(null);}}>Resume {recoverable.file.name}</button><button onClick={async()=>{await deleteDraft(recoverable.key);setRecoverable(null);}}>Discard draft</button></div></div>}
              {/* File Upload */}
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-6 sm:p-12 text-center cursor-pointer transition-colors ${isDragActive
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-gray-300 hover:border-blue-400'
                  }`}
              >
                <input {...getInputProps()} />
                <FiUpload className="mx-auto text-4xl sm:text-5xl text-gray-400 mb-4" />
                {isDragActive ? (
                  <p className="text-lg text-blue-600">Drop your PDF here...</p>
                ) : (
                  <>
                    <p className="text-lg text-gray-700 mb-2">
                      Drag & drop your PDF here, or click to select
                    </p>
                    <p className="text-sm text-gray-500">
                      Only PDF files are supported
                    </p>
                  </>
                )}
              </div>

              {/* Selected File Info */}
              {selectedFile && (
                <div className="mt-6 p-4 bg-blue-50 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-gray-900">{selectedFile.name}</p>
                      <p className="text-sm text-gray-600">
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                    <button
                      onClick={handleReset}
                      className="text-red-600 hover:text-red-700 text-sm"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}

              {/* Features List */}
              <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-start space-x-3">
                  <FiCheckCircle className="text-green-500 mt-1 flex-shrink-0" />
                  <div>
                    <h3 className="font-semibold text-gray-900">Add Text</h3>
                    <p className="text-sm text-gray-600">
                      Insert custom text anywhere on your PDF
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <FiCheckCircle className="text-green-500 mt-1 flex-shrink-0" />
                  <div>
                    <h3 className="font-semibold text-gray-900">Highlight</h3>
                    <p className="text-sm text-gray-600">
                      Add colored highlights to important sections
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <FiCheckCircle className="text-green-500 mt-1 flex-shrink-0" />
                  <div>
                    <h3 className="font-semibold text-gray-900">Watermark</h3>
                    <p className="text-sm text-gray-600">
                      Add diagonal watermarks to all pages
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <FiCheckCircle className="text-green-500 mt-1 flex-shrink-0" />
                  <div>
                    <h3 className="font-semibold text-gray-900">Annotations</h3>
                    <p className="text-sm text-gray-600">
                      Draw shapes and add visual markers
                    </p>
                  </div>
                </div>
              </div>

              {user && <label className="mt-6 block text-sm">Save output to <select className="ml-2 border rounded p-2" value={storageType} onChange={event=>setStorageType(event.target.value)}><option value="temporary">Temporary storage (1 hour)</option><option value="cloud">Cloud storage (30 days)</option></select></label>}
              {/* Start Editing Button */}
              <label className="block mt-6 text-sm font-medium">Editing mode
                <select aria-label="Editing mode" value={editorMode} onChange={event=>setEditorMode(event.target.value)} className="block w-full border rounded p-2 mt-2">
                  <option value="page">Page editor — preserve positioned layouts</option>
                  <option value="flow">Document Flow — reflow body text across pages</option>
                </select>
              </label>
              {editorMode==='flow'&&<p className="mt-2 text-sm text-slate-600">For body-text documents up to 30 pages. Paragraphs repaginate as you type, using Noto Sans. Headers, footers and artwork stay fixed; use the page editor for tables or columns.</p>}
              <div className="mt-8">
                <button
                  onClick={handleStartEditing}
                  disabled={!selectedFile || loading}
                  className="w-full py-3 px-6 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Processing...' : 'Start Editing'}
                </button>
              </div>
            </>
          ) : (
            /* Success Result */
            <div className="text-center">
              <div className="mb-6">
                <FiCheckCircle className="mx-auto text-6xl text-green-500 mb-4" />
                <h2 className="text-2xl font-bold text-gray-900 mb-2">
                  PDF Edited Successfully!
                </h2>
                <p className="text-gray-600">{result.message}</p>
              </div>

              {/* Edit Summary */}
              <div className="bg-gray-50 rounded-lg p-6 mb-6">
                <h3 className="font-semibold text-gray-900 mb-4">Edits Applied</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Texts</p>
                    <p className="text-2xl font-bold text-blue-600">
                      {result.editsApplied?.texts || 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-600">Highlights</p>
                    <p className="text-2xl font-bold text-yellow-600">
                      {result.editsApplied?.annotations || 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-600">Watermark</p>
                    <p className="text-2xl font-bold text-purple-600">
                      {result.editsApplied?.watermark ? 'Yes' : 'No'}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-600">File Size</p>
                    <p className="text-2xl font-bold text-gray-700">
                      {(result.fileSize / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <button
                  onClick={handleDownload}
                  className="px-8 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Download Edited PDF
                </button>
                <button onClick={handlePreview} className="px-8 py-3 border rounded-lg">Preview exported PDF</button>
                <button
                  onClick={handleReset}
                  className="px-8 py-3 bg-gray-200 text-gray-700 font-semibold rounded-lg hover:bg-gray-300 transition-colors"
                >
                  Edit Another PDF
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Info Section */}
        <div className="mt-8 text-center text-sm text-gray-600">
          <p>
            Your PDF will be automatically deleted after 1 hour for security.
          </p>
          <p className="mt-2">
            Signed-in users can save output files to cloud storage for 30 days. Drafts stay on this device for up to 24 hours.
          </p>
        </div>
      </div>

      {/* Rich SEO Content */}
      <ToolContentSection
        title="Edit PDF Online - Add Text and Shapes"
        content={{
          introduction: [
            "Need to edit a PDF like a real document instead of placing annotations on top? Our canvas-based PDF editor extracts page content into editable objects so you can modify text directly in the browser.",
            "Whether you need to correct a typo, move text, add content, or adjust layout, the editor keeps the workflow fast and browser-friendly."
          ],
          benefits: [
            "Edit extracted PDF text on a canvas",
            "Add new text, images, and shapes",
            "Move, resize, and delete objects",
            "Undo and redo canvas changes",
            "Works directly in your browser",
            "Secure PDF reconstruction on download"
          ],
          howToSteps: [
            "Upload your PDF document.",
            "Edit the extracted text or add new content on the canvas.",
            "Move, resize, or delete items as needed.",
            "Adjust font and object styling in the side panel.",
            "Click 'Save & Download' to rebuild the PDF."
          ],
          faqs: [
            {
              question: "Can I edit existing text?",
              answer: "Yes. Existing page text is extracted into editable canvas objects so you can change the content, position, size, and styling before the PDF is rebuilt."
            },
            {
              question: "Is it free to use?",
              answer: "Yes, all basic editing tools like adding text and drawing are free to use."
            },
            {
              question: "Can I save my progress?",
              answer: "Editing drafts are saved on this device for up to 24 hours. Cloud storage keeps exported files for 30 days."
            }
          ]
        }}
      />

      {preview && <PdfPreview file={preview} onClose={()=>setPreview(null)}/>}
      {/* PDF Editor Modal */}
      {
        showEditor && selectedFile && (
          React.createElement(editorMode==='flow'?FlowPdfEditor:PdfEditorCanvas, {
            file:selectedFile,
            onSave:handleSaveEdits,
            onCancel:() => setShowEditor(false)
          })
        )
      }

      {/* Video Ad Modal */}
      {
        showAdModal && result && (
          <VideoAdModal
            isOpen={showAdModal}
            onClose={() => setShowAdModal(false)}
            onAdComplete={() => toast.success('PDF edited successfully!')}
            downloadUrl={result.downloadUrl}
            fileName={result.fileName}
          />
        )
      }
    </div >
  );
};

export default EditPdf;
