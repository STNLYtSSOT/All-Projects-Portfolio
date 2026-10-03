import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import LoadingSpinner from './LoadingSpinner';
import Toast from './Toast';
import { useToast } from './useToast';
import { getContainerBg, getBadgeBg, getCompactInputStyle, getModalOverlayBg, getModalBoxBg } from '../lib/theme';

interface LogsViewProps {
  type: 'minutes' | 'records';
  isDarkMode: boolean;
  permissionTier: string;
  /** Opens straight into the archive (used when a notification points there). */
  initialShowArchive?: boolean;
}

interface DocumentItem {
  id: string;
  title: string;
  meta_details: string;
  additional_info: string;
  file_extension: string;
  file_name: string | null;
  storage_path: string;
  doc_type: 'minutes' | 'records';
  uploaded_by: string | null;
  replaced_files: string[] | null;
  created_at: string;
  deleted_at: string | null;
  deleted_by_name: string | null;
  delete_reason: string | null;
}

const DOCUMENT_COLUMNS =
  'id, title, meta_details, additional_info, file_extension, file_name, storage_path, doc_type, uploaded_by, replaced_files, created_at, deleted_at, deleted_by_name, delete_reason';

// functions.invoke() hides the response body of non-2xx replies behind a
// generic message; the Edge Function puts the real reason in { error }.
const readInvokeError = async (error: unknown): Promise<string> => {
  const response = (error as { context?: Response }).context;
  if (response && typeof response.json === 'function') {
    try {
      const body = await response.json();
      if (body?.error) return String(body.error);
    } catch {
      // fall through to the generic message
    }
  }
  return error instanceof Error ? error.message : 'Unknown error';
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' });

export default function LogsView({ type, isDarkMode, permissionTier, initialShowArchive = false }: LogsViewProps) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [archived, setArchived] = useState<DocumentItem[]>([]);
  const [view, setView] = useState<'live' | 'archive'>(initialShowArchive ? 'archive' : 'live');
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [showUploadForm, setShowUploadForm] = useState(false);
  // Bumped after any change so the lists re-fetch.
  const [refreshCounter, setRefreshCounter] = useState(0);
  const { showToast, toastMessage, triggerToast } = useToast();

  // Upload form
  const [docTitle, setDocTitle] = useState('');
  const [docNote, setDocNote] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Edit modal
  const [editingDoc, setEditingDoc] = useState<DocumentItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editCategory, setEditCategory] = useState<'minutes' | 'records'>(type);
  const [editFile, setEditFile] = useState<File | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete (archive) modal
  const [archivingDoc, setArchivingDoc] = useState<DocumentItem | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [isArchiving, setIsArchiving] = useState(false);

  // Restore and permanent delete (archive view)
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [purgingDoc, setPurgingDoc] = useState<DocumentItem | null>(null);
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [isPurging, setIsPurging] = useState(false);

  const isAdmin = permissionTier === 'Admin';
  const containerBg = getContainerBg(isDarkMode);
  const badgeBg = getBadgeBg(isDarkMode);
  const inputBg = getCompactInputStyle(isDarkMode);
  const titleText = isDarkMode ? 'text-slate-200' : 'text-slate-800';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const modalOverlay = getModalOverlayBg(isDarkMode);
  const modalBox = getModalBoxBg(isDarkMode);

  const canManage = (item: DocumentItem) => isAdmin || (!!item.uploaded_by && item.uploaded_by === currentUserId);

  const headingInfo = type === 'minutes' ? {
    title: 'Board Meeting Minutes',
    subtitle: 'Browse official corporate assembly records, resolutions, and general secretary minutes logs.',
    notePlaceholder: 'e.g., 6 Directors present'
  } : {
    title: 'Corporate Records & Document Archives',
    subtitle: 'Access historical balance sheet statements, regulatory fillings, and audit logs.',
    notePlaceholder: 'e.g., Audited by Deloitte'
  };

  useEffect(() => {
    const loadUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUserId(user?.id ?? null);
    };
    loadUser();
  }, []);

  useEffect(() => {
    const fetchDocuments = async () => {
      try {
        setIsLoading(true);
        const [liveRes, archiveRes] = await Promise.all([
          supabase.from('corporate_documents').select(DOCUMENT_COLUMNS)
            .eq('doc_type', type).is('deleted_at', null)
            .order('created_at', { ascending: false }),
          // Row-level security decides what the archive shows: an Admin sees
          // everything, an uploader only their own archived documents.
          supabase.from('corporate_documents').select(DOCUMENT_COLUMNS)
            .eq('doc_type', type).not('deleted_at', 'is', null)
            .order('deleted_at', { ascending: false }),
        ]);

        if (liveRes.error) throw liveRes.error;
        setDocuments((liveRes.data || []) as DocumentItem[]);
        setArchived(archiveRes.error ? [] : ((archiveRes.data || []) as DocumentItem[]));
      } catch (err) {
        console.error('Failed reading documents collection logs:', err);
        triggerToast('Could not load documents. If this persists, confirm the documents migration (06) has been run.', 5000);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDocuments();
  }, [type, refreshCounter, triggerToast]);

  const refresh = () => setRefreshCounter(prev => prev + 1);

  const handleDocumentUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !docTitle.trim()) return;

    try {
      setIsUploading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('You are not signed in.');

      const fileExt = selectedFile.name.split('.').pop()?.toUpperCase() || 'UNK';
      const cleanFileName = `${Date.now()}_${selectedFile.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
      const bucketFilePath = `${type}/${cleanFileName}`;

      // File names are unique (timestamped), so nothing is ever overwritten.
      const { error: storageError } = await supabase.storage
        .from('corporate-vault')
        .upload(bucketFilePath, selectedFile, { upsert: false });
      if (storageError) throw storageError;

      const humanSize = `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`;

      const { error: dbError } = await supabase
        .from('corporate_documents')
        .insert({
          doc_type: type,
          title: docTitle.trim(),
          file_name: cleanFileName,
          storage_path: bucketFilePath,
          file_extension: fileExt,
          meta_details: humanSize,
          additional_info: docNote.trim() || 'Internal file upload logs entry.',
          uploaded_by: user.id,
        });

      if (dbError) {
        // Best effort: browsers cannot delete vault files, so if this is
        // refused the file stays in storage unreferenced and unreachable.
        await supabase.storage.from('corporate-vault').remove([bucketFilePath]);
        throw dbError;
      }

      setDocTitle('');
      setDocNote('');
      setSelectedFile(null);
      setShowUploadForm(false);
      refresh();
      triggerToast('Document uploaded successfully.');
    } catch (err: unknown) {
      console.error('Critical multi-device document processing failed:', err instanceof Error ? err.message : 'Unknown error');
      triggerToast('Upload procedure encountered configuration errors.', 4000);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownload = async (item: DocumentItem) => {
    try {
      setDownloadingId(item.id);

      // Recorded in the audit log. A logging hiccup never blocks the download.
      const { error: logError } = await supabase.rpc('log_document_download', { p_id: item.id });
      if (logError) console.error('Download could not be logged:', logError.message);

      // corporate-vault is private, so generate a short-lived signed URL (5 minutes).
      const { data, error } = await supabase.storage
        .from('corporate-vault')
        .createSignedUrl(item.storage_path, 300);
      if (error || !data?.signedUrl) throw error || new Error('Could not generate a download link.');

      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('Failed generating signed download URL:', err);
      triggerToast('Could not generate a download link for this document.', 4000);
    } finally {
      setDownloadingId(null);
    }
  };

  // ---- Edit -------------------------------------------------------------
  const openEdit = (item: DocumentItem) => {
    setEditingDoc(item);
    setEditTitle(item.title);
    setEditNote(item.additional_info);
    setEditCategory(item.doc_type);
    setEditFile(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !editTitle.trim()) return;

    let uploadedPath: string | null = null;
    try {
      setIsSavingEdit(true);
      const updates: Record<string, unknown> = {
        title: editTitle.trim(),
        additional_info: editNote.trim() || editingDoc.additional_info,
        doc_type: editCategory,
      };

      if (editFile) {
        const fileExt = editFile.name.split('.').pop()?.toUpperCase() || 'UNK';
        const cleanFileName = `${Date.now()}_${editFile.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
        const newPath = `${editCategory}/${cleanFileName}`;

        const { error: storageError } = await supabase.storage
          .from('corporate-vault')
          .upload(newPath, editFile, { upsert: false });
        if (storageError) throw storageError;
        uploadedPath = newPath;

        Object.assign(updates, {
          file_name: cleanFileName,
          storage_path: newPath,
          file_extension: fileExt,
          meta_details: `${(editFile.size / (1024 * 1024)).toFixed(2)} MB`,
          // The previous file is kept on record, never discarded.
          replaced_files: [...(editingDoc.replaced_files || []), editingDoc.storage_path],
        });
      }

      const { data, error } = await supabase
        .from('corporate_documents')
        .update(updates)
        .eq('id', editingDoc.id)
        .select('id');

      if (error) throw error;
      if (!data || data.length === 0) throw new Error('You do not have permission to change this document.');

      setEditingDoc(null);
      refresh();
      triggerToast(editFile ? 'Document updated and file replaced.' : 'Document updated.');
    } catch (err) {
      if (uploadedPath) await supabase.storage.from('corporate-vault').remove([uploadedPath]);
      console.error('Document update failed:', err);
      triggerToast(err instanceof Error ? err.message : 'Could not update this document.', 4000);
    } finally {
      setIsSavingEdit(false);
    }
  };

  // ---- Delete = move to archive ----------------------------------------
  const handleArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archivingDoc) return;
    try {
      setIsArchiving(true);
      const { data, error } = await supabase
        .from('corporate_documents')
        .update({ deleted_at: new Date().toISOString(), delete_reason: archiveReason.trim() || null })
        .eq('id', archivingDoc.id)
        .select('id');

      if (error) throw error;
      if (!data || data.length === 0) throw new Error('You do not have permission to delete this document.');

      setArchivingDoc(null);
      setArchiveReason('');
      refresh();
      triggerToast('Moved to the archive. It can be restored at any time.');
    } catch (err) {
      console.error('Archiving failed:', err);
      triggerToast(err instanceof Error ? err.message : 'Could not delete this document.', 4000);
    } finally {
      setIsArchiving(false);
    }
  };

  const handleRestore = async (item: DocumentItem) => {
    try {
      setRestoringId(item.id);
      const { data, error } = await supabase
        .from('corporate_documents')
        .update({ deleted_at: null })
        .eq('id', item.id)
        .select('id');

      if (error) throw error;
      if (!data || data.length === 0) throw new Error('You do not have permission to restore this document.');

      refresh();
      triggerToast('Document restored.');
    } catch (err) {
      console.error('Restore failed:', err);
      triggerToast(err instanceof Error ? err.message : 'Could not restore this document.', 4000);
    } finally {
      setRestoringId(null);
    }
  };

  // ---- Permanent delete (Admin, from the archive only) ------------------
  const handlePurge = async () => {
    if (!purgingDoc || purgeConfirmText.trim().toUpperCase() !== 'DELETE') return;
    try {
      setIsPurging(true);
      const { data, error } = await supabase.functions.invoke('purge-document', { body: { documentId: purgingDoc.id } });
      if (error) throw new Error(await readInvokeError(error));
      if (data?.error) throw new Error(data.error);

      setPurgingDoc(null);
      setPurgeConfirmText('');
      refresh();
      triggerToast(data?.filesFailed > 0
        ? 'Document deleted, but some stored files could not be removed.'
        : 'Document permanently deleted.');
    } catch (err) {
      console.error('Permanent delete failed:', err);
      triggerToast(err instanceof Error ? err.message : 'Could not delete this document.', 4000);
    } finally {
      setIsPurging(false);
    }
  };

  const iconButtonClass = 'p-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50';

  const renderCard = (item: DocumentItem, inArchive: boolean) => (
    <div key={item.id} className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-all ${containerBg}`}>
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${badgeBg}`}>
            {item.file_extension}
          </span>
          <span className="text-[10px] text-slate-500 font-medium">{item.meta_details}</span>
        </div>
        <h3 className={`text-sm font-bold pt-1 wrap-break-word ${titleText}`}>{item.title}</h3>
        <p className="text-[11px] text-slate-400 wrap-break-word">{item.additional_info}</p>
        {inArchive && (
          <div className="pt-1.5 space-y-0.5">
            <p className="text-[10px] text-amber-500 font-semibold">
              Archived {item.deleted_at ? formatDate(item.deleted_at) : ''}{item.deleted_by_name ? ` by ${item.deleted_by_name}` : ''}
            </p>
            {item.delete_reason && <p className="text-[10px] text-slate-500 wrap-break-word">Reason: {item.delete_reason}</p>}
          </div>
        )}
      </div>

      <div className="flex flex-row sm:flex-col lg:flex-row gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => handleDownload(item)}
          disabled={downloadingId === item.id}
          aria-label="Download"
          title="Download"
          className={`${iconButtonClass} bg-indigo-600/10 text-indigo-400 hover:bg-indigo-600 hover:text-white`}
        >
          {downloadingId === item.id ? (
            <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin block" />
          ) : (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          )}
        </button>

        {!inArchive && canManage(item) && (
          <>
            <button type="button" onClick={() => openEdit(item)} aria-label="Edit" title="Edit"
              className={`${iconButtonClass} bg-sky-600/10 text-sky-400 hover:bg-sky-600 hover:text-white`}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </button>
            <button type="button" onClick={() => { setArchivingDoc(item); setArchiveReason(''); }} aria-label="Delete" title="Delete"
              className={`${iconButtonClass} bg-rose-600/10 text-rose-400 hover:bg-rose-600 hover:text-white`}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </>
        )}

        {inArchive && canManage(item) && (
          <button type="button" onClick={() => handleRestore(item)} disabled={restoringId === item.id} aria-label="Restore" title="Restore"
            className={`${iconButtonClass} bg-emerald-600/10 text-emerald-400 hover:bg-emerald-600 hover:text-white`}>
            {restoringId === item.id ? (
              <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin block" />
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4m-4 4l4 4" />
              </svg>
            )}
          </button>
        )}

        {inArchive && isAdmin && (
          <button type="button" onClick={() => { setPurgingDoc(item); setPurgeConfirmText(''); }} aria-label="Delete permanently" title="Delete permanently"
            className={`${iconButtonClass} bg-rose-600/10 text-rose-400 hover:bg-rose-600 hover:text-white`}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );

  if (isLoading && documents.length === 0 && archived.length === 0) {
    return (
      <>
        <div className={`p-12 rounded-2xl border text-center ${containerBg}`}>
          <LoadingSpinner isDarkMode={isDarkMode} message="Retrieving vault documents..." />
        </div>
        {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
      </>
    );
  }

  const inArchiveView = view === 'archive';

  return (
    <div className="space-y-6 text-left animate-fade-in">

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{inArchiveView ? `Archive · ${headingInfo.title}` : headingInfo.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {inArchiveView
              ? 'Deleted documents are kept here. Restore one to bring it back, exactly as it was.'
              : headingInfo.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => { setView(inArchiveView ? 'live' : 'archive'); setShowUploadForm(false); }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {inArchiveView ? '← Back to documents' : `Archive (${archived.length})`}
          </button>
          {!inArchiveView && (
            <button
              onClick={() => setShowUploadForm(!showUploadForm)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              {showUploadForm ? 'Cancel Upload' : '+ Upload Document'}
            </button>
          )}
        </div>
      </div>

      {!inArchiveView && showUploadForm && (
        <form onSubmit={handleDocumentUpload} className={`p-5 rounded-2xl border space-y-4 max-w-xl ${containerBg}`}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">File Integration Vault Gateway</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" placeholder="Document Title / Assembly Name" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} required />
            <input type="text" placeholder={headingInfo.notePlaceholder} value={docNote} onChange={(e) => setDocNote(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} required />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input type="file" accept=".pdf,.docx,.jpeg,.jpg,.png,.zip,.xlsx,.pptx" onChange={(e) => setSelectedFile(e.target.files?.[0] || null)} className="text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/10 file:text-indigo-400 hover:file:bg-indigo-600/20 file:cursor-pointer min-w-0" required />
            <button type="submit" disabled={isUploading} className="sm:ml-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer">
              {isUploading ? 'Transferring...' : 'Execute Upload'}
            </button>
          </div>
        </form>
      )}

      {inArchiveView && (
        <div className={`p-4 rounded-xl border text-xs text-slate-400 ${containerBg}`}>
          {isAdmin
            ? 'You can see every archived document. Anyone who uploaded a document can see and restore their own.'
            : 'You can see the documents you uploaded that were archived, and restore them.'}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(inArchiveView ? archived : documents).length > 0
          ? (inArchiveView ? archived : documents).map((item) => renderCard(item, inArchiveView))
          : (
            <div className="md:col-span-2 text-center py-12 text-slate-500 text-xs">
              {inArchiveView
                ? 'Nothing in the archive.'
                : 'No dynamic workspace files uploaded inside this vault subcategory yet.'}
            </div>
          )}
      </div>

      <div className={`p-4 rounded-xl border flex items-center gap-3 text-xs opacity-60 ${containerBg}`}>
        <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
        <p className="text-slate-400">Uploads, edits, deletions and downloads of these documents are recorded in the Audit Log.</p>
      </div>

      {/* Edit */}
      {editingDoc && (
        <div className={`fixed inset-0 z-50 overflow-y-auto ${modalOverlay}`}>
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => !isSavingEdit && setEditingDoc(null)}>
            <form onSubmit={handleSaveEdit} className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${modalBox}`} onClick={(e) => e.stopPropagation()}>
              <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Edit Document</h3>

              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Title</label>
                <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} required />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Note</label>
                <input type="text" value={editNote} onChange={(e) => setEditNote(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} required />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Category</label>
                <select value={editCategory} onChange={(e) => setEditCategory(e.target.value as 'minutes' | 'records')} className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`}>
                  <option value="minutes">Board Meeting Minutes</option>
                  <option value="records">Corporate Records</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Replace file (optional)</label>
                <input type="file" accept=".pdf,.docx,.jpeg,.jpg,.png,.zip,.xlsx,.pptx" onChange={(e) => setEditFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/10 file:text-indigo-400 hover:file:bg-indigo-600/20 file:cursor-pointer" />
                <p className="text-[10px] text-slate-500">Current file: {editingDoc.file_extension}, {editingDoc.meta_details}. A replaced file is kept on record, not discarded.</p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingDoc(null)} disabled={isSavingEdit} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                <button type="submit" disabled={isSavingEdit} className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSavingEdit ? 'Saving...' : 'Save Changes'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete = move to archive */}
      {archivingDoc && (
        <div className={`fixed inset-0 z-50 overflow-y-auto ${modalOverlay}`}>
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => !isArchiving && setArchivingDoc(null)}>
            <form onSubmit={handleArchive} className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${modalBox}`} onClick={(e) => e.stopPropagation()}>
              <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Delete Document</h3>
              <p className={`text-sm font-bold wrap-break-word ${strongText}`}>{archivingDoc.title}</p>
              <p className="text-xs text-slate-400 leading-relaxed">
                This moves the document to the archive. Nothing is lost: it disappears from this list, and you (or an Admin) can restore it later. Others are notified, and the Audit Log records who did it.
              </p>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Reason (optional)</label>
                <textarea value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)} rows={2} maxLength={300} placeholder="e.g. Uploaded by mistake" className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-hidden resize-none ${inputBg}`} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setArchivingDoc(null)} disabled={isArchiving} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                <button type="submit" disabled={isArchiving} className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isArchiving ? 'Moving...' : 'Move to Archive'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permanent delete (Admin, archive only) */}
      {purgingDoc && (
        <div className={`fixed inset-0 z-50 overflow-y-auto ${modalOverlay}`}>
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => !isPurging && setPurgingDoc(null)}>
            <div className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${modalBox}`} onClick={(e) => e.stopPropagation()}>
              <h3 className="text-xs font-bold uppercase text-rose-400 tracking-wider">Delete Permanently</h3>
              <p className={`text-sm font-bold wrap-break-word ${strongText}`}>{purgingDoc.title}</p>
              <p className="text-xs text-slate-400 leading-relaxed">
                This removes the record and every stored file for this document, including any earlier versions. It cannot be undone. The Audit Log keeps a record that it happened.
              </p>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400 block">Type <span className="font-bold text-rose-400">DELETE</span> to confirm</label>
                <input type="text" value={purgeConfirmText} onChange={(e) => setPurgeConfirmText(e.target.value)} disabled={isPurging} autoComplete="off" placeholder="DELETE" className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPurgingDoc(null)} disabled={isPurging} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                <button type="button" onClick={handlePurge} disabled={isPurging || purgeConfirmText.trim().toUpperCase() !== 'DELETE'} className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isPurging ? 'Deleting...' : 'Delete Forever'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
