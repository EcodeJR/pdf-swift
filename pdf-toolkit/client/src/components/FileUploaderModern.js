import React from 'react';
import FileUploader from './FileUploader';
export default function FileUploaderModern({
  accept,
  onFileSelect,
  maxFiles = 1,
  maxSize,
  selectedFiles = [],
  disabled = false
}) {
  return <FileUploader acceptedFiles={accept} onFilesSelect={onFileSelect} maxFiles={maxFiles} maxSize={maxSize} selectedFiles={selectedFiles} disabled={disabled} onRemoveFile={index => onFileSelect(selectedFiles.filter((_, i) => i !== index))} />;
}
