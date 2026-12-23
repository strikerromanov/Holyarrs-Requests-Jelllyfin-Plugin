using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.HolyArrsRequests.Api;

/// <summary>The settings page's "Test connection" button.</summary>
public partial class HolyArrsRequestsController
{
    private static readonly Version OldestHolyArrs = new(1, 4);

    /// <summary>Admins: does a HolyArrs answer at this address with this key? Tests what is typed, before saving.</summary>
    [HttpPost("Admin/TestConnection")]
    public async Task<ActionResult> TestConnection([FromBody] ConnectionBody body)
    {
        var denied = AdminOnly(needReady: false);
        if (denied is not null)
        {
            return denied;
        }

        if (!Uri.TryCreate(body?.Url?.Trim(), UriKind.Absolute, out var uri) || (uri.Scheme != "http" && uri.Scheme != "https"))
        {
            return Ok(new { ok = false, message = "The address should start with http:// or https://, for example http://192.168.1.10:6262." });
        }

        var key = body!.ApiKey?.Trim();
        if (string.IsNullOrEmpty(key) || key.Any(c => c is < '!' or > '~'))
        {
            return Ok(new { ok = false, message = "Enter an API key from HolyArrs." });
        }

        try
        {
            using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            using var req = new HttpRequestMessage(HttpMethod.Get, uri.ToString().TrimEnd('/') + "/api/v1/app/about");
            req.Headers.Add("X-Api-Key", key);
            using var resp = await Http.SendAsync(req, stop.Token).ConfigureAwait(false);
            if ((int)resp.StatusCode is 401 or 403)
            {
                return Ok(new { ok = false, message = "HolyArrs answered, but refused the API key." });
            }

            var about = resp.IsSuccessStatusCode ? ParseOrNull(await resp.Content.ReadAsStringAsync(stop.Token).ConfigureAwait(false)) as JsonObject : null;
            var version = Str(about?["version"]);
            if (version is null)
            {
                return Ok(new { ok = false, message = $"Something answered (code {(int)resp.StatusCode}), but it doesn't look like HolyArrs. Check the port." });
            }

            var old = Version.TryParse(version.TrimStart('v').Split('-')[0], out var v) && v < OldestHolyArrs;
            return Ok(new { ok = !old, version, message = old ? $"Connected, but this is HolyArrs {version}. The plugin needs 1.4 or newer." : $"Connected to HolyArrs {version}." });
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or UriFormatException)
        {
            return Ok(new { ok = false, message = "No answer from that address. Jellyfin's server has to be able to reach it." });
        }
    }

    public class ConnectionBody
    {
        [JsonPropertyName("url")]
        public string? Url { get; set; }

        [JsonPropertyName("apiKey")]
        public string? ApiKey { get; set; }
    }
}
