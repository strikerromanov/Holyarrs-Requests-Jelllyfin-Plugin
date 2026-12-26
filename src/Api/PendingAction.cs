using System.Collections.Concurrent;

namespace Jellyfin.Plugin.HolyArrsRequests.Api;

/// <summary>Reject competing operations on the same key without blocking unrelated requests.</summary>
internal sealed class PendingAction : IDisposable
{
    private static readonly ConcurrentDictionary<string, byte> Active = new();
    private readonly string _key;

    private PendingAction(string key)
    {
        _key = key;
        Acquired = Active.TryAdd(key, 0);
    }

    public bool Acquired { get; private set; }

    public static PendingAction Start(string key) => new(key);

    public void Dispose()
    {
        if (Acquired)
        {
            Acquired = false;
            Active.TryRemove(_key, out _);
        }
    }
}
