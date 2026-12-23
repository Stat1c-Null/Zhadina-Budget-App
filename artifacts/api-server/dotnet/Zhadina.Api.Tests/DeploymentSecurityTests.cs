using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Zhadina.Api.Data;
using Zhadina.Api.Features.Auth;

namespace Zhadina.Api.Tests;

public class DeploymentSecurityTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string GoodPassword = "correct-horse-1";

    // Identity normalizes the email and hashes the password, so oversized input must be refused before it gets there.
    [Theory]
    [InlineData("/api/auth/sign-up")]
    [InlineData("/api/auth/login")]
    public async Task OversizedCredentials_AreFieldErrors(string path)
    {
        var response = await factory.CreateClient().PostAsJsonAsync(
            path, new CredentialsRequest(new string('a', 260) + "@example.com", new string('1', 300)));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains("email", problem!.Errors.Keys);
        Assert.Contains("password", problem.Errors.Keys);
    }

    [Theory]
    [InlineData("/api/health")]
    [InlineData("/api/accounts")] // Signed out, so this checks error responses too.
    public async Task Responses_AreNotCachedOrSniffed(string path)
    {
        var response = await factory.CreateClient().GetAsync(path);

        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    // Without this every new instance makes its own keys and rejects cookies issued by the others.
    [Fact]
    public async Task SessionKeys_AreStoredInTheDatabase()
    {
        await factory.CreateClient().PostAsJsonAsync(
            "/api/auth/sign-up", new CredentialsRequest($"user-{Guid.NewGuid():N}@example.com", GoodPassword));

        using var scope = factory.Services.CreateScope();
        Assert.True(await scope.ServiceProvider.GetRequiredService<AppDbContext>().DataProtectionKeys.AnyAsync());
    }
}

public class ProductionApiFactory : RateLimitedApiFactory
{
    protected override string EnvironmentName => "Production";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddSingleton<IStartupFilter, ProxyPeerFilter>());
    }

    // The test server has no peer address. Replit's router isn't on loopback as far as the API can tell.
    private class ProxyPeerFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, following) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.5");
                return following(context);
            });
            next(app);
        };
    }
}

public class ProductionRateLimitTests(ProductionApiFactory factory) : IClassFixture<ProductionApiFactory>
{
    private async Task<HttpStatusCode> Login(string forwardedFor)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
        {
            Content = JsonContent.Create(new CredentialsRequest("nobody@example.com", "wrong-password-1")),
        };
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        return (await factory.CreateClient().SendAsync(request)).StatusCode;
    }

    // The limit is 2. The last address is the one the proxy added; anything before it came from the client.
    [Fact]
    public async Task LimitFollowsTheAddressTheProxyAdded()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, await Login("203.0.113.1"));
        Assert.Equal(HttpStatusCode.Unauthorized, await Login("198.51.100.7, 203.0.113.1"));
        // Making up a new first address doesn't buy more attempts.
        Assert.Equal(HttpStatusCode.TooManyRequests, await Login("198.51.100.8, 203.0.113.1"));
        // Someone else isn't locked out by it.
        Assert.Equal(HttpStatusCode.Unauthorized, await Login("203.0.113.2"));
    }
}
