import LoadError from './LoadError';
import LoadingSpinner from './LoadingSpinner';
import ZoomDialog from './ZoomDialog';
import { Panel } from './StatsDetails';
import { useSettingsProfile } from './useSettingsProfile';

interface ProfileCardProps {
  isDarkMode: boolean;
  initials: string;
  permissionTier: string;
  onOpenProfile: () => void;
  onClose: () => void;
}

const ignoreUpdate = () => {};

function Details({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="text-sm divide-y divide-line">
      {items.map(item => (
        <div key={item.label} className="flex justify-between gap-4 py-2.5">
          <dt className="text-soft shrink-0">{item.label}</dt>
          <dd className={`min-w-0 text-right wrap-anywhere ${item.value ? 'font-semibold' : 'text-soft'}`}>{item.value || 'Not added'}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The member's own saved details, enlarged from the header photo. Editing stays on the Profile page. */
export default function ProfileCard({ isDarkMode, initials, permissionTier, onOpenProfile, onClose }: ProfileCardProps) {
  const { isLoading, hasLoadError, retryLoad, avatarUrl, profileData } = useSettingsProfile('account', ignoreUpdate);

  return (
    <ZoomDialog title="Your profile" link={{ label: 'Go to profile', onClick: onOpenProfile }} onClose={onClose}>
      {isLoading ? (
        <div className="py-12"><LoadingSpinner isDarkMode={isDarkMode} message="Loading your profile..." /></div>
      ) : hasLoadError ? (
        <LoadError message="Your profile could not be loaded." onRetry={retryLoad} />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
            <div className="w-28 h-28 sm:w-32 sm:h-32 shrink-0 rounded-full overflow-hidden bg-linear-to-tr from-sky-400 to-indigo-500 grid place-items-center text-3xl font-bold text-white">
              {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <span>{initials}</span>}
            </div>
            <div className="min-w-0">
              <p className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight wrap-anywhere">{profileData.full_name || 'No name added'}</p>
              {profileData.username && <p className="mt-1 text-sm text-soft wrap-anywhere">@{profileData.username}</p>}
              <p className="mt-3 inline-block px-3 py-1 rounded-lg bg-raised text-xs font-semibold">{permissionTier}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Panel title="Personal details">
              <Details items={[
                { label: 'Email', value: profileData.email },
                { label: 'Phone', value: profileData.phone_number },
                { label: 'Department', value: profileData.department },
              ]} />
            </Panel>
            <Panel title="Address">
              <Details items={[
                { label: 'State', value: profileData.state },
                { label: 'Country', value: profileData.country },
                { label: 'Postal code', value: profileData.postal_code },
                { label: 'Tax ID', value: profileData.tax_id },
              ]} />
            </Panel>
          </div>
        </div>
      )}
    </ZoomDialog>
  );
}
