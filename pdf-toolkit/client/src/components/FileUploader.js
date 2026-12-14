import React, { useCallback, useId, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { FiUploadCloud, FiX, FiFile, FiChevronUp, FiChevronDown } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useCapabilities } from '../context/CapabilitiesContext';
export const formatFileSize = bytes => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3);
  return `${Number((bytes / 1024 ** unit).toFixed(1))} ${['B', 'KB', 'MB', 'GB'][unit]}`;
};
export default function FileUploader({
  onFilesSelect,
  acceptedFiles,
  maxFiles = 1,
  maxSize,
  selectedFiles = [],
  onRemoveFile,
  disabled = false,
  appendFiles = false,
  onReorderFile
}) {
  const {
    user
  } = useAuth();
  const capabilities = useCapabilities();
  const plan = user?.isPremium ? capabilities.premium : capabilities.free;
  const sizeLimit = Math.min(maxSize || plan.maxFileBytes, plan.maxFileBytes);
  const countLimit = Math.min(maxFiles, plan.maxFiles);
  const [error, setError] = useState('');
  const id = useId();
  const formats = Object.values(acceptedFiles || {}).flat().map(extension => extension.replace('.', '').toUpperCase()).join(', ');
  const onDrop = useCallback((accepted, rejected) => {
    setError('');
    if (rejected.length) {
      const codes = rejected.flatMap(file => file.errors.map(item => item.code));
      if (codes.includes('too-many-files')) setError(`Choose up to ${countLimit} ${countLimit === 1 ? 'file' : 'files'} at a time.`);else if (codes.includes('file-too-large')) setError(`This file is too large. Choose files within the ${formatFileSize(sizeLimit)} combined upload limit.`);else setError(`This format is not supported. Choose ${formats || 'a supported file'}.`);
      return;
    }
    const combined = appendFiles ? [...selectedFiles, ...accepted.filter(file => !selectedFiles.some(existing => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified))] : accepted;
    if (combined.length > countLimit) {
      setError(`Choose up to ${countLimit} files in total. Remove a file before adding another.`);
      return;
    }
    if (combined.reduce((total, file) => total + file.size, 0) > sizeLimit) {
      setError(`The combined upload exceeds ${formatFileSize(sizeLimit)}. Choose fewer or smaller files.`);
      return;
    }
    if (accepted.length) onFilesSelect(combined);
  }, [onFilesSelect, sizeLimit, countLimit, formats, appendFiles, selectedFiles]);
  const {
    getRootProps,
    getInputProps,
    isDragActive
  } = useDropzone({
    onDrop,
    accept: acceptedFiles,
    maxFiles: countLimit,
    maxSize: sizeLimit,
    multiple: countLimit > 1,
    disabled
  });
  return <div className="w-full">
    <input {...getInputProps({
      'aria-label': 'Upload files'
    })} />
    <div {...getRootProps({
      role: 'button',
      'aria-label': `Choose ${formats || 'document'} ${countLimit > 1 ? 'files' : 'file'}`,
      'aria-describedby': `${id}-limits${error ? ' ' + id + '-error' : ''}`,
      'aria-disabled': disabled
    })} className="upload-dropzone" data-active={isDragActive} data-disabled={disabled}>
      <span className="upload-icon">
        <FiUploadCloud aria-hidden="true" />
      </span>
      <h3>
        {isDragActive ? 'Drop your files here' : 'Drop your files here'}
      </h3>
      <p>or <span className="upload-browse">browse files</span> on your device</p>
      <p id={`${id}-limits`} className="upload-limits">
        {formats || 'Supported documents'} · {formatFileSize(sizeLimit)} combined upload limit{countLimit > 1 ? ` · Up to ${countLimit} files` : ''}
      </p>
    </div>
    {error && <p id={`${id}-error`} role="alert" className="upload-error">
      {error}
    </p>}
    {selectedFiles.length > 0 && <div className="mt-4 space-y-2">
      <p className="text-xs text-gray-500 mb-3" role="status">
        {selectedFiles.length} {selectedFiles.length === 1 ? 'file' : 'files'} selected · {formatFileSize(selectedFiles.reduce((total, file) => total + file.size, 0))}
      </p>
      {selectedFiles.map((file, index) => <div className="upload-file" key={`${file.name}-${index}`}>
        <FiFile aria-hidden="true" />
        <div className="upload-file-info">
          <p title={file.name}>
            {file.name}
          </p>
          <p>
            {formatFileSize(file.size)}
          </p>
        </div>
        {onReorderFile && <div className="file-order">
          <button type="button" aria-label={`Move ${file.name} earlier`} disabled={disabled || index === 0} onClick={() => onReorderFile(index, index - 1)}>
            <FiChevronUp />
          </button>
          <button type="button" aria-label={`Move ${file.name} later`} disabled={disabled || index === selectedFiles.length - 1} onClick={() => onReorderFile(index, index + 1)}>
            <FiChevronDown />
          </button>
        </div>}{onRemoveFile && <button type="button" disabled={disabled} aria-label={`Remove ${file.name}`} onClick={() => {
          setError('');
          onRemoveFile(index);
        }}>
          <FiX />
        </button>}
      </div>)}
    </div>}
  </div>;
}
