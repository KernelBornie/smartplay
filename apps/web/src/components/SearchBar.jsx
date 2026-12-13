export default function SearchBar({
  query,
  onChange,
  sourceFilter = 'all',
  onSourceFilterChange,
  sourceTabs,
  resultCount,
  placeholder = 'Search local & online songs by title or artist...'
}) {
  const tabs = sourceTabs || [
    { id: 'all', label: 'All' },
    { id: 'online', label: 'Online' },
    { id: 'local', label: '📱 Local' }
  ];

  return (
    <div
      style={{
        background: '#141414',
        border: '1px solid #262626',
        borderRadius: '14px',
        padding: '12px 16px',
        marginBottom: '24px',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        flexWrap: 'wrap'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 260px', minWidth: '200px' }}>
        <span style={{ fontSize: '18px', color: '#1db954' }}>🔍</span>
        <input
          type="search"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label="Search songs by title or artist"
          style={{
            flex: 1,
            background: '#1c1c1c',
            border: '1px solid #303030',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#fff',
            fontSize: '14px',
            outline: 'none'
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Clear search"
            style={{
              background: '#2a2a2a',
              border: 'none',
              color: '#ccc',
              borderRadius: '8px',
              padding: '8px 12px',
              cursor: 'pointer',
              fontSize: '13px'
            }}
          >
            ✕ Clear
          </button>
        )}
      </div>

      {onSourceFilterChange && (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          {tabs.map((tab) => {
            const active = sourceFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSourceFilterChange(tab.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '16px',
                  border: active ? '1px solid #1db954' : '1px solid #333',
                  background: active ? '#1db954' : '#1e1e1e',
                  color: active ? '#000' : '#ccc',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {query.trim() && typeof resultCount === 'number' && (
        <span style={{ color: '#888', fontSize: '12px' }}>
          {resultCount} {resultCount === 1 ? 'match' : 'matches'}
        </span>
      )}
    </div>
  );
}
