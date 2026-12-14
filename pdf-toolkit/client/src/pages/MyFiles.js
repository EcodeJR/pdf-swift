import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { FiDownload, FiTrash2, FiFileText, FiFolder, FiArrowRight, FiSearch, FiClock, FiCloud, FiRefreshCw } from 'react-icons/fi';
import { userAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { downloadFile } from '../services/downloads';
import { formatFileSize } from '../components/FileUploader';
import VideoAdModal from '../components/VideoAdModal';
import Modal from '../components/Modal';
export default function MyFiles() {
  const {
    user
  } = useAuth();
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [storage, setStorage] = useState('all');
  const [sort, setSort] = useState('newest');
  const [download, setDownload] = useState(null);
  const [artifactGroup, setArtifactGroup] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError,setDeleteError] = useState('');
  const fetchFiles = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await userAPI.getFiles();
      setFiles(data.files || []);
      setError('');
    } catch (error) {
      setError('Your files could not be loaded. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    fetchFiles();
    const interval = setInterval(() => {
      if (!document.hidden) fetchFiles();
    }, 60000);
    return () => clearInterval(interval);
  }, [fetchFiles]);
  const remove = async () => {
    setDeleteError('');
    setDeleting(true);
    try {
      await userAPI.deleteFile(deletion._id);
      setFiles(previous => previous.filter(file => file._id !== deletion._id));
      setDeletion(null);
      toast.success('File deleted');
    } catch (error) {
      setDeleteError('This file could not be deleted. Please try again.');
    } finally {
      setDeleting(false);
    }
  };
  const getDownload = file => {
    if (!user?.isPremium) setDownload(file);else downloadFile(file.downloadUrl, file.outputFileName).catch(error => toast.error(error.message));
  };
  const visible = files.filter(file => (storage === 'all' || file.storageType === storage) && file.outputFileName.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => sort === 'name' ? a.outputFileName.localeCompare(b.outputFileName) : sort === 'size' ? b.fileSize - a.fileSize : new Date(b.createdAt) - new Date(a.createdAt));
  const expiry = file => {
    if (!file.expiresAt) return file.storageType === 'cloud' ? 'Cloud storage · 30-day retention' : 'Temporary storage';
    const minutes = Math.max(0, Math.ceil((new Date(file.expiresAt) - Date.now()) / 60000));
    if (minutes < 1) return 'Expired';
    if (minutes >= 1440) return `Expires in ${Math.ceil(minutes / 1440)} days`;
    if (minutes >= 60) return `Expires in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    return `Expires in ${minutes} min`;
  };
  return <div className="files-page">
    <header className="account-page-header">
      <div>
        <span className="eyebrow">YOUR WORKSPACE</span>
        <h1>My files</h1>
        <p>Keep track of your documents and their expiry dates.</p>
      </div>
      <Link to="/#tools" className="btn-primary">New document <FiArrowRight />
      </Link>
    </header>
    <div className="files-content">
      <div className="file-filters">
        <label className="tool-search">
          <FiSearch />
          <span className="sr-only">Search files</span>
          <input type="search" placeholder="Search your files…" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <label>
          <span className="sr-only">Storage type</span>
          <select value={storage} onChange={event => setStorage(event.target.value)}>
            <option value="all">All storage</option>
            <option value="temporary">Temporary</option>
            <option value="cloud">Cloud</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Sort files</span>
          <select value={sort} onChange={event => setSort(event.target.value)}>
            <option value="newest">Newest first</option>
            <option value="name">Name A–Z</option>
            <option value="size">Largest first</option>
          </select>
        </label>
        <button onClick={fetchFiles} disabled={refreshing} aria-label="Refresh files">
          <FiRefreshCw className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>
      {error && <div className="upload-error" role="alert">
        {error} <button onClick={fetchFiles} className="underline font-semibold">Try again</button>
      </div>}
      {loading ? <div className="file-empty" role="status">Loading your files…</div> : !visible.length ? <div className="file-empty">
        <span className="upload-icon">
          <FiFolder />
        </span>
        <h2>
          {files.length ? 'No matching files' : error ? 'Files unavailable' : 'A fresh workspace.'}
        </h2>
        <p>
          {files.length ? 'Try another name or storage filter.' : error ? 'Use the refresh button to try again.' : 'Your converted files will appear here when you’re signed in.'}
        </p>
        {files.length ? <button className="btn-secondary mt-5" onClick={() => {
          setQuery('');
          setStorage('all');
        }}>Clear filters</button> : <Link to="/#tools" className="btn-primary mt-5">Explore PDF tools <FiArrowRight />
        </Link>}
      </div> : <>
        <p role="status" className="text-xs text-gray-500 mb-5">Showing {visible.length} of {files.length} files</p>
        <div className="file-grid">
          {visible.map(file => <article key={file._id} className="file-card">
            <div className="file-card-preview">
              <FiFileText />
              <span>
                {file.outputFileName.split('.').pop().toUpperCase()}
              </span>
            </div>
            <h2 title={file.outputFileName}>
              {file.outputFileName}
            </h2>
            <p className="file-meta">
              {formatFileSize(file.fileSize)} · {new Date(file.createdAt).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
              })}
            </p>
            <p className="file-expiry">
              {file.storageType === 'cloud' ? <FiCloud /> : <FiClock />}{expiry(file)}
            </p>
            <div className="file-actions">
              <button className="btn-secondary" onClick={() => file.artifacts?.length > 1 ? setArtifactGroup(file) : getDownload(file)}>
                <FiDownload /> {file.artifacts?.length > 1 ? `${file.artifacts.length} files` : "Download"}
              </button>
              <button className="file-delete" aria-label={`Delete ${file.outputFileName}`} onClick={() => {setDeleteError('');setDeletion(file);}}>
                <FiTrash2 />
              </button>
            </div>
          </article>)}
        </div>
      </>}
    </div>
    {artifactGroup && <Modal label="Download converted files" onClose={() => setArtifactGroup(null)} className="confirmation-modal">
      <div className="p-6">
        <h2 className="text-xl font-semibold">Choose a file to download</h2>
        <p className="text-sm text-gray-600 mt-2 mb-5">Each PDF page was converted to a separate image.</p>
        <div className="space-y-2">
          {artifactGroup.artifacts.map((artifact, index) => <button key={artifact.filename} className="btn-secondary w-full" onClick={() => {
            setArtifactGroup(null);
            getDownload({
              ...artifactGroup,
              downloadUrl: artifact.downloadUrl,
              outputFileName: artifact.filename
            });
          }}>
            <FiDownload /> Download page {index + 1}
          </button>)}
        </div>
        <button className="mt-4 text-sm p-2 block mx-auto" onClick={() => setArtifactGroup(null)}>Close</button>
      </div>
    </Modal>}
    {deletion && <Modal label="Delete file" onClose={() => setDeletion(null)} busy={deleting} className="confirmation-modal">
      <div className="p-6">
        <h2 className="text-xl font-semibold">Delete this file?</h2>
          {deleteError&&<p role="alert" className="upload-error">{deleteError}</p>}
        <p className="text-sm text-gray-600 mt-3 break-words">“{deletion.outputFileName}” will be permanently removed from your files.</p>
        <div className="flex gap-3 justify-end mt-6">
          <button className="btn-secondary" disabled={deleting} onClick={() => setDeletion(null)}>Keep file</button>
          <button className="btn-primary bg-red-700" disabled={deleting} onClick={remove}>
            {deleting ? 'Deleting…' : 'Delete file'}
          </button>
        </div>
      </div>
    </Modal>}
    {download && <VideoAdModal isOpen onClose={() => setDownload(null)} onAdComplete={() => {}} downloadUrl={download.downloadUrl} fileName={download.outputFileName} />}
  </div>;
}
