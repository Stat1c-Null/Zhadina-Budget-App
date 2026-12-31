using System.Threading.RateLimiting;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Zhadina.Api.Data;
using Zhadina.Api.Features.Auth;
using Zhadina.Api.Features.Accounts;
using Zhadina.Api.Features.Assets;
using Zhadina.Api.Features.Categories;
using Zhadina.Api.Features.Reset;
using Zhadina.Api.Features.Settings;
using Zhadina.Api.Features.Transactions;
using Zhadina.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

// The largest real request is a transaction, well under 1 KB. Kestrel's default is 30 MB.
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(DatabaseConnection.Resolve(builder.Configuration)));

// Session cookies are encrypted with these keys. On Replit the disk doesn't outlive an instance, so keys kept
// there would sign everyone out on each restart, and two instances couldn't read each other's cookies.
builder.Services.AddDataProtection()
    .SetApplicationName("Zhadina.Api")
    .PersistKeysToDbContext<AppDbContext>();

builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies();
builder.Services.AddAuthorization();

builder.Services
    .AddIdentityCore<AppUser>(options =>
    {
        options.User.RequireUniqueEmail = true;
        options.Password.RequiredLength = 8;
        options.Password.RequireDigit = true;
        options.Password.RequireLowercase = false;
        options.Password.RequireUppercase = false;
        options.Password.RequireNonAlphanumeric = false;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    })
    .AddEntityFrameworkStores<AppDbContext>()
    .AddSignInManager();

builder.Services.ConfigureApplicationCookie(options =>
{
    options.Cookie.Name = "zhadina_auth";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;
    // In production TLS ends at Replit's edge and requests reach us over plain http,
    // so SameAsRequest could drop the Secure flag.
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
        ? CookieSecurePolicy.SameAsRequest
        : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromDays(14);
    options.SlidingExpiration = true;
    // This is an API: answer with status codes instead of redirecting to a login page.
    options.Events.OnRedirectToLogin = context =>
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    };
    options.Events.OnRedirectToAccessDenied = context =>
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    };
});

// The rate limiter needs the visitor's address. Replit's router adds it to X-Forwarded-For and Next.js passes that on.
// In production any peer is trusted; that's safe only while this port stays on loopback, behind Next.js.
// ForwardLimit counts proxies from our end: the last address is the router's word, earlier ones may be made up.
// If the rejection log below shows a proxy's address instead of a visitor's, raise ForwardedHeaders__ForwardLimit.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    if (builder.Environment.IsDevelopment())
        return;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    options.ForwardLimit = builder.Configuration.GetValue("ForwardedHeaders:ForwardLimit", 1);
});

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = (context, _) =>
    {
        context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("RateLimiting")
            .LogWarning("Too many sign-in attempts from {ClientIp}. Addresses left in X-Forwarded-For: {ForwardedFor}",
                context.HttpContext.Connection.RemoteIpAddress,
                context.HttpContext.Request.Headers["X-Forwarded-For"].ToString());
        return ValueTask.CompletedTask;
    };
    options.AddPolicy(AuthEndpoints.RateLimitPolicy, context =>
    {
        var permitLimit = context.RequestServices.GetRequiredService<IConfiguration>()
            .GetValue("RateLimiting:AuthPermitLimit", 10);
        return RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = permitLimit, Window = TimeSpan.FromMinutes(1) });
    });
});

builder.Services.AddProblemDetails();

var app = builder.Build();

// lean-ctx: migrate-on-startup is fine for a single instance; switch to an EF migration bundle
// in the deploy build step if the app ever runs several instances at once.
using (var scope = app.Services.CreateScope())
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.Migrate();

app.UseForwardedHeaders();
if (!app.Environment.IsDevelopment())
    app.UseHsts();

// Set as the response starts, because the exception handler clears headers set earlier.
app.Use((context, next) =>
{
    context.Response.OnStarting(() =>
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        return Task.CompletedTask;
    });
    return next(context);
});

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/health", () => TypedResults.Ok(new { status = "ok" }));
app.MapAuthEndpoints();
app.MapAccountEndpoints();
app.MapAssetEndpoints();
app.MapSettingsEndpoints();
app.MapCategoryEndpoints();
app.MapResetEndpoints();
app.MapTransactionEndpoints();

app.Run();

public partial class Program;
