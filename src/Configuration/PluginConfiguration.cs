using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.HolyArrsRequests.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>HolyArrs address as Jellyfin's server reaches it, e.g. http://192.168.1.99:6262.</summary>
    public string HolyArrsUrl { get; set; } = "http://192.168.1.99:6262";

    /// <summary>HolyArrs address as people's browsers reach it, for the admin link. Blank: same as HolyArrsUrl.</summary>
    public string HolyArrsWebUrl { get; set; } = string.Empty;

    /// <summary>HolyArrs API key. Kept server-side; never sent to browsers.</summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>Second HolyArrs address as Jellyfin's server reaches it (optional), e.g. a French HolyArrs.</summary>
    public string SecondHolyArrsUrl { get; set; } = string.Empty;

    /// <summary>Second HolyArrs address in a browser, for the admin link. Blank: same as SecondHolyArrsUrl.</summary>
    public string SecondHolyArrsWebUrl { get; set; } = string.Empty;

    /// <summary>Second HolyArrs API key. Kept server-side; never sent to browsers.</summary>
    public string SecondApiKey { get; set; } = string.Empty;

    /// <summary>Name for the second HolyArrs, shown in settings, e.g. "French".</summary>
    public string SecondName { get; set; } = string.Empty;

    /// <summary>Before 1.14, only read to fill SecondUserIds. Jellyfin user names, comma separated, whose requests go to the second HolyArrs. Everyone else uses the main one.</summary>
    public string SecondUsers { get; set; } = string.Empty;

    /// <summary>Whether non-admin users may request. Admins always may.</summary>
    public bool AllowAllUsers { get; set; } = true;

    /// <summary>Default rule: requests go to HolyArrs straight away. Off: an admin approves them in the Requests tab first.</summary>
    public bool DefaultAutoApprove { get; set; } = true;

    /// <summary>Show everyone's requests, and who asked, to all users: Requests tab, title pages and home page. Off: members see only their own.</summary>
    public bool ShowEveryoneRequests { get; set; }

    /// <summary>People may pause, replace or remove downloads of titles they asked for. Admins always may.</summary>
    public bool OwnDownloadControls { get; set; }

    /// <summary>Default rule: may pick a 4K quality.</summary>
    public bool DefaultAllow4K { get; set; } = true;

    /// <summary>Default rule: movie requests per 7 days (0 = no limit).</summary>
    public int DefaultMovieLimit { get; set; }

    /// <summary>Default rule: show requests per 7 days (0 = no limit).</summary>
    public int DefaultShowLimit { get; set; }

    /// <summary>2: people are kept by user id. Lower: SecondUsers and SeasonDownloadUsers still have to be moved over.</summary>
    public int SettingsVersion { get; set; }

    /// <summary>Ids (without dashes) of the users whose requests go to the second HolyArrs.</summary>
    public string[] SecondUserIds { get; set; } = System.Array.Empty<string>();

    /// <summary>Everyone gets the "Download season" button.</summary>
    public bool SeasonDownloadEveryone { get; set; }

    /// <summary>Ids (without dashes) of the users with a "Download season" button.</summary>
    public string[] SeasonDownloadUserIds { get; set; } = System.Array.Empty<string>();

    /// <summary>Default rule: seasons requested per 7 days (0 = no limit).</summary>
    public int DefaultSeasonLimit { get; set; }

    /// <summary>Default rule: the quality picked first, as HolyArrs names it ("standard", "4k"). Blank: HolyArrs's own order.</summary>
    public string DefaultQuality { get; set; } = string.Empty;

    /// <summary>Default rule: may report problems.</summary>
    public bool DefaultCanReport { get; set; } = true;

    /// <summary>Users with their own rules. Admins always may request, without approval or limits.</summary>
    public UserRule[] UserRules { get; set; } = System.Array.Empty<UserRule>();

    /// <summary>Country for streaming services (two letters). Blank: Jellyfin's metadata country.</summary>
    public string StreamingRegion { get; set; } = string.Empty;

    /// <summary>Discord webhook address for notifications (optional).</summary>
    public string NotifyDiscordUrl { get; set; } = string.Empty;

    /// <summary>ntfy topic address, e.g. https://ntfy.sh/my-topic. "{user}" in it gives each person their own topic (optional).</summary>
    public string NotifyNtfyUrl { get; set; } = string.Empty;

    /// <summary>ntfy access token, for protected topics (optional).</summary>
    public string NotifyNtfyToken { get; set; } = string.Empty;

    /// <summary>Any address that takes a JSON POST for each notification (optional).</summary>
    public string NotifyWebhookUrl { get; set; } = string.Empty;

    /// <summary>Notify about people's requests: approved, turned down, ready to watch, watchlist titles out.</summary>
    public bool NotifyMembers { get; set; } = true;

    /// <summary>Notify admins: requests waiting for approval and new problem reports.</summary>
    public bool NotifyAdmins { get; set; } = true;

    /// <summary>People may turn on notifications on their own phone, through a private ntfy topic.</summary>
    public bool PersonalNotifications { get; set; } = true;

    /// <summary>The ntfy server for people's own notifications.</summary>
    public string PersonalNtfyServer { get; set; } = "https://ntfy.sh";

    /// <summary>MDBList API key, for IMDb, Rotten Tomatoes, Metacritic, Letterboxd and Trakt scores (optional).</summary>
    public string MdbListApiKey { get; set; } = string.Empty;

    /// <summary>Show "Coming to your library" and "Your watchlist" rows on Jellyfin's home page.</summary>
    public bool ShowHomeRows { get; set; } = true;

    /// <summary>Show what HolyArrs's clean-up rules are about to remove: home page row, title pages and notifications.</summary>
    public bool ShowLeavingSoon { get; set; } = true;

    /// <summary>Everyone may keep a title that is about to leave; otherwise only admins.</summary>
    public bool EveryoneMayKeep { get; set; } = true;

    /// <summary>Show the Calendar tab.</summary>
    public bool ShowCalendar { get; set; } = true;

    /// <summary>Show download progress on Jellyfin posters and title pages.</summary>
    public bool ShowPosterProgress { get; set; } = true;

    /// <summary>Show admins a "Manage in HolyArrs" link on movie and show pages.</summary>
    public bool ShowAdminLink { get; set; } = true;

    /// <summary>Show a separate Downloads tab with live progress of downloads.</summary>
    public bool ShowDownloadsTab { get; set; } = true;

    /// <summary>Before 1.14, only read to fill SeasonDownloadUserIds. Jellyfin user names, comma separated, who get a "Download season" button. "*": everyone. Blank: nobody.</summary>
    public string SeasonDownloadUsers { get; set; } = string.Empty;

    /// <summary>Add a "HolyArrs" channel, so apps without the web pages (Android TV, LG, Swiftfin) can browse and request.</summary>
    public bool EnableChannel { get; set; } = true;

    /// <summary>Language of the plugin's screens: "auto" (each person's Jellyfin display language), "en" or "fr".</summary>
    public string Language { get; set; } = "auto";
}
