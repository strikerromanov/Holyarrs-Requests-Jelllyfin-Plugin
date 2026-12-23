using Jellyfin.Plugin.HolyArrsRequests.Channel;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Channels;
using MediaBrowser.Controller.Plugins;
using Microsoft.Extensions.DependencyInjection;

namespace Jellyfin.Plugin.HolyArrsRequests;

/// <summary>Registers the HolyArrs channel and the startup step, which Jellyfin finds through its services.</summary>
public class ServiceRegistrator : IPluginServiceRegistrator
{
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        serviceCollection.AddSingleton<IChannel, HolyArrsChannel>();
        serviceCollection.AddHostedService<StartupService>();
    }
}
