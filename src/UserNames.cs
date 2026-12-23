using System.Collections.Concurrent;
using Jellyfin.Plugin.HolyArrsRequests.Api;
using MediaBrowser.Controller.Library;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.HolyArrsRequests;

/// <summary>Turns Jellyfin user names into ids and back, so settings and history survive a rename.</summary>
internal static class UserNames
{
    private static readonly TimeSpan Keep = TimeSpan.FromSeconds(20);
    private static readonly ConcurrentDictionary<string, (string? Value, DateTime At)> Seen = new(StringComparer.OrdinalIgnoreCase);

    internal static IUserManager? Users { get; set; }

    /// <summary>The user's id without dashes, or null when nobody has that name.</summary>
    internal static string? IdOf(string? name) =>
        string.IsNullOrWhiteSpace(name) ? null : Remember("n:" + name.Trim(), () => Users?.GetUserByName(name.Trim())?.Id.ToString("N"));

    /// <summary>The user's name now, or the name we had when the id is unknown or the user is gone.</summary>
    internal static string NameOf(string? id, string fallback) =>
        Guid.TryParse(id, out var guid) && guid != Guid.Empty ? Remember("i:" + id, () => Users?.GetUserById(guid)?.Username) ?? fallback : fallback;

    internal static bool Contains(string[]? ids, string? id) => id is not null && ids is not null && ids.Contains(id, StringComparer.OrdinalIgnoreCase);

    internal static string[] SplitNames(string? names) =>
        (names ?? string.Empty).Split(new[] { ',', ';', '\n' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static string? Remember(string key, Func<string?> find)
    {
        if (Seen.TryGetValue(key, out var hit) && DateTime.UtcNow - hit.At < Keep)
        {
            return hit.Value;
        }

        var value = find();
        Seen[key] = (value, DateTime.UtcNow);
        return value;
    }
}

/// <summary>At startup: moves settings and history that used user names over to user ids.</summary>
public class StartupService : IHostedService
{
    private readonly IUserManager _users;
    private readonly ILogger<StartupService> _logger;

    public StartupService(IUserManager users, ILogger<StartupService> logger)
    {
        _users = users;
        _logger = logger;
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        UserNames.Users = _users;
        try
        {
            MoveSettings();
            await HolyArrsRequestsController.AddUserIds().ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            // Never keep Jellyfin from starting.
            _logger.LogError(ex, "HolyArrs Requests could not move its settings to user ids");
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private void MoveSettings()
    {
        var plugin = Plugin.Instance;
        if (plugin is null || plugin.Configuration.SettingsVersion >= 2)
        {
            return;
        }

        var cfg = plugin.Configuration;
        cfg.SecondUserIds = Ids(cfg.SecondUsers, "the second HolyArrs");
        var names = UserNames.SplitNames(cfg.SeasonDownloadUsers);
        cfg.SeasonDownloadEveryone = names.Contains("*");
        cfg.SeasonDownloadUserIds = Ids(string.Join(",", names.Where(n => n != "*")), "Download season");
        cfg.SettingsVersion = 2;
        plugin.SaveConfiguration();
        _logger.LogInformation("HolyArrs Requests settings moved to user ids: {Second} on the second HolyArrs, {Season} with Download season", cfg.SecondUserIds.Length, cfg.SeasonDownloadUserIds.Length);
    }

    private string[] Ids(string? names, string what)
    {
        var ids = new List<string>();
        foreach (var name in UserNames.SplitNames(names))
        {
            if (UserNames.IdOf(name) is { } id)
            {
                ids.Add(id);
            }
            else
            {
                _logger.LogWarning("HolyArrs Requests: no Jellyfin user called {Name}, listed for {What}", name, what);
            }
        }

        return ids.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }
}
