import React, { useState, useRef } from 'react';
import {
  HardDrive,
  UploadCloud,
  FolderPlus,
  Image as ImageIcon,
  Film,
  Music,
  FileText,
  Archive,
  Search,
  Download,
  Trash2,
  CopyCheck,
  Clock,
  Folder,
  Eye,
} from 'lucide-react';

interface CloudDriveProps {
  token: string;
  filesData: {
    files: any[];
    folders: any[];
    storageUsedBytes: number;
    storageQuotaBytes: number;
  };
  onRefresh: () => void;
}

export const CloudDrive: React.FC<CloudDriveProps> = ({
  token,
  filesData,
  onRefresh,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedFolder, setSelectedFolder] = useState<string>('root');
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [expiresHours, setExpiresHours] = useState<string>('');
  const [compressImage, setCompressImage] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewFile, setPreviewFile] = useState<any | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setUploadProgress(15);

    try {
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folderId', selectedFolder);
        formData.append('compressed', String(compressImage));
        if (expiresHours) formData.append('expiresHours', expiresHours);

        setUploadProgress(Math.round(((i + 0.5) / fileList.length) * 100));

        await fetch('/api/files/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
      }
      setUploadProgress(100);
      onRefresh();
    } finally {
      setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
      }, 500);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await fetch('/api/files/folders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: newFolderName.trim(), isShared: true }),
    });
    setNewFolderName('');
    onRefresh();
  };

  const handleDeleteFile = async (id: string) => {
    await fetch(`/api/files/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (previewFile?.id === id) setPreviewFile(null);
    onRefresh();
  };

  const usedMB = ((filesData.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2);
  const quotaMB = ((filesData.storageQuotaBytes || 500 * 1024 * 1024) / (1024 * 1024)).toFixed(0);
  const pct = Math.min(
    100,
    Math.round(((filesData.storageUsedBytes || 0) / (filesData.storageQuotaBytes || 524288000)) * 100)
  );

  const filteredFiles = (filesData.files || []).filter((f) => {
    if (selectedFolder !== 'root' && f.folderId !== selectedFolder) return false;
    if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
    if (
      searchQuery.trim() &&
      !f.originalName.toLowerCase().includes(searchQuery.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6 text-white">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-brand-blue" />
            Shared Media &amp; Cloud Files
          </h2>
          <p className="text-xs text-[#B6B8C3]">
            Upload photos, videos, audio, documents &amp; archives with automatic version history, duplicate detection, and expiring links.
          </p>
        </div>

        <div className="bg-[#151136]/85 border border-white/10 rounded-2xl p-3.5 min-w-[260px] shadow-xl">
          <div className="flex items-center justify-between text-xs font-semibold text-white mb-1.5">
            <span>Storage Used</span>
            <span className="text-brand-blue">
              {usedMB} MB / {quotaMB} MB ({pct}%)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              style={{ width: `${Math.max(2, pct)}%` }}
              className="h-full bg-brand-blue rounded-full transition-all"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileUpload(e.dataTransfer.files);
          }}
          className="lg:col-span-7 bg-[#151136]/80 border-2 border-dashed border-brand-blue/30 hover:border-brand-blue rounded-3xl p-7 flex flex-col items-center justify-center text-center transition-all shadow-2xl"
        >
          <UploadCloud className="w-10 h-10 text-brand-blue mb-2" />
          <div className="text-sm font-bold text-white">
            Drag &amp; Drop Images, Videos, Audio, PDFs or Archives
          </div>
          <p className="text-xs text-[#B6B8C3] mt-1 mb-4">
            Automatic duplicate detection, metadata extraction &amp; version history
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mb-4 text-xs text-[#B6B8C3]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={compressImage}
                onChange={(e) => setCompressImage(e.target.checked)}
                className="rounded"
              />
              Optimize Media
            </label>

            <select
              value={expiresHours}
              onChange={(e) => setExpiresHours(e.target.value)}
              className="bg-[#0E0B26] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white"
            >
              <option value="">Link: Never Expires</option>
              <option value="1">Expiring Link: 1 Hour</option>
              <option value="24">Expiring Link: 24 Hours</option>
              <option value="168">Expiring Link: 7 Days</option>
            </select>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
          >
            {uploading ? `Uploading (${uploadProgress}%)...` : 'Select Files to Upload'}
          </button>
        </div>

        <div className="lg:col-span-5 bg-[#151136]/85 border border-white/10 rounded-3xl p-5 space-y-4 shadow-2xl">
          <form onSubmit={handleCreateFolder} className="flex gap-2">
            <input
              type="text"
              placeholder="New Shared Folder Name..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="flex-1 bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" /> Create
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedFolder('root')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 ${
                selectedFolder === 'root'
                  ? 'bg-brand-blue text-brand-dark font-semibold'
                  : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10'
              }`}
            >
              <Folder className="w-3.5 h-3.5" /> All Files
            </button>
            {(filesData.folders || []).map((fld) => (
              <button
                key={fld.id}
                onClick={() => setSelectedFolder(fld.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 ${
                  selectedFolder === fld.id
                    ? 'bg-brand-blue text-brand-dark font-semibold'
                    : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10'
                }`}
              >
                <Folder className="w-3.5 h-3.5" /> {fld.name}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#B6B8C3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search uploaded files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'All Types' },
              { id: 'image', label: 'Images', icon: ImageIcon },
              { id: 'video', label: 'Videos', icon: Film },
              { id: 'audio', label: 'Audio', icon: Music },
              { id: 'pdf', label: 'PDFs', icon: FileText },
              { id: 'archive', label: 'Archives', icon: Archive },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                  categoryFilter === cat.id
                    ? 'bg-brand-blue text-brand-dark'
                    : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {previewFile && (
        <div className="bg-[#161238] border border-white/15 text-white rounded-3xl p-5 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold">{previewFile.originalName}</h4>
              <p className="text-xs text-[#B6B8C3]">
                v{previewFile.version} • {formatBytes(previewFile.size)}
              </p>
            </div>
            <button
              onClick={() => setPreviewFile(null)}
              className="px-3.5 py-1.5 rounded-full bg-white/10 text-xs hover:bg-white/15"
            >
              Close Preview
            </button>
          </div>

          <div className="bg-black/80 rounded-2xl p-4 flex items-center justify-center max-h-[420px] overflow-hidden">
            {previewFile.category === 'image' && (
              <img
                src={previewFile.url}
                alt={previewFile.originalName}
                className="max-h-[380px] object-contain rounded"
              />
            )}
            {previewFile.category === 'video' && (
              <video src={previewFile.url} controls className="max-h-[380px] w-full" />
            )}
            {previewFile.category === 'audio' && (
              <audio src={previewFile.url} controls className="w-full max-w-md" />
            )}
            {(previewFile.category === 'pdf' || previewFile.category === 'document' || previewFile.category === 'archive') && (
              <iframe
                src={previewFile.url}
                title={previewFile.originalName}
                className="w-full h-[360px] bg-white rounded"
              />
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredFiles.map((file) => (
          <div
            key={file.id}
            className="bg-[#151136]/85 border border-white/10 rounded-3xl overflow-hidden shadow-xl flex flex-col justify-between"
          >
            <div>
              <div className="h-36 bg-[#0B0820] flex items-center justify-center relative overflow-hidden">
                {file.category === 'image' ? (
                  <img
                    src={file.url}
                    alt={file.originalName}
                    className="w-full h-full object-cover"
                  />
                ) : file.category === 'video' ? (
                  <Film className="w-10 h-10 text-brand-blue" />
                ) : file.category === 'audio' ? (
                  <Music className="w-10 h-10 text-emerald-400" />
                ) : file.category === 'archive' ? (
                  <Archive className="w-10 h-10 text-amber-400" />
                ) : (
                  <FileText className="w-10 h-10 text-[#B6B8C3]" />
                )}

                <div className="absolute top-2 left-2 flex gap-1">
                  <span className="px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-semibold">
                    v{file.version || 1}
                  </span>
                  {file.isDuplicate && (
                    <span
                      title="Duplicate file detected"
                      className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-semibold flex items-center gap-0.5"
                    >
                      <CopyCheck className="w-3 h-3" /> Dup
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-xs font-bold text-white truncate" title={file.originalName}>
                  {file.originalName}
                </div>
                <div className="text-[11px] text-[#B6B8C3] mt-0.5">
                  {formatBytes(file.size)} • By {file.uploaderName}
                </div>
                {file.expiresAt && (
                  <div className="text-[10px] text-amber-300 flex items-center gap-1 mt-1">
                    <Clock className="w-3 h-3" /> Expires{' '}
                    {new Date(file.expiresAt).toLocaleDateString()}
                  </div>
                )}
              </div>
            </div>

            <div className="px-3.5 py-2.5 bg-white/5 border-t border-white/10 flex items-center justify-between">
              <button
                onClick={() => setPreviewFile(file)}
                className="text-xs font-semibold text-brand-blue hover:underline flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" /> Preview
              </button>
              <div className="flex items-center gap-2">
                <a
                  href={file.url}
                  download={file.originalName}
                  className="text-[#B6B8C3] hover:text-white"
                  title="Download"
                >
                  <Download className="w-4 h-4" />
                </a>
                <button
                  onClick={() => handleDeleteFile(file.id)}
                  className="text-[#B6B8C3] hover:text-red-400"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
