using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Zhadina.Api.Data;
using Zhadina.Api.Infrastructure;

namespace Zhadina.Api.Features.Assets;

public static class AssetEndpoints
{
    public static IEndpointRouteBuilder MapAssetEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/assets").RequireAuthorization();

        group.MapGet("/", List);
        group.MapPost("/", Create);
        group.MapPut("/{id:guid}", Update);
        group.MapDelete("/{id:guid}", Delete);

        return app;
    }

    private static async Task<Ok<List<AssetResponse>>> List(ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        var assets = await db.Assets
            .Where(a => a.UserId == userId)
            .OrderBy(a => a.CreatedAt)
            .Select(a => new AssetResponse(a.Id, a.Name, a.Type, a.Value))
            .ToListAsync();
        return TypedResults.Ok(assets);
    }

    private static async Task<Results<Created<AssetResponse>, ValidationProblem>> Create(
        AssetRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        if (Validate(request) is { } errors)
            return TypedResults.ValidationProblem(errors);

        var asset = new Asset
        {
            UserId = principal.UserId(),
            Name = request.Name!.Trim(),
            Type = Enum.Parse<AssetType>(request.Type!),
            Value = request.Value!.Value,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        db.Assets.Add(asset);
        await db.SaveChangesAsync();

        return TypedResults.Created($"/api/assets/{asset.Id}", ToResponse(asset));
    }

    private static async Task<Results<Ok<AssetResponse>, NotFound, ValidationProblem>> Update(
        Guid id, AssetRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        if (Validate(request) is { } errors)
            return TypedResults.ValidationProblem(errors);

        var asset = await FindOwned(db, id, principal);
        if (asset is null)
            return TypedResults.NotFound();

        asset.Name = request.Name!.Trim();
        asset.Type = Enum.Parse<AssetType>(request.Type!);
        asset.Value = request.Value!.Value;
        await db.SaveChangesAsync();

        return TypedResults.Ok(ToResponse(asset));
    }

    private static async Task<Results<NoContent, NotFound>> Delete(
        Guid id, ClaimsPrincipal principal, AppDbContext db)
    {
        var asset = await FindOwned(db, id, principal);
        if (asset is null)
            return TypedResults.NotFound();

        db.Assets.Remove(asset);
        await db.SaveChangesAsync();

        return TypedResults.NoContent();
    }

    // Another user's asset answers exactly like a missing one, so ids can't be probed.
    private static Task<Asset?> FindOwned(AppDbContext db, Guid id, ClaimsPrincipal principal)
    {
        var userId = principal.UserId();
        return db.Assets.SingleOrDefaultAsync(a => a.Id == id && a.UserId == userId);
    }

    private static AssetResponse ToResponse(Asset asset) => new(asset.Id, asset.Name, asset.Type, asset.Value);

    private static Dictionary<string, string[]>? Validate(AssetRequest request)
    {
        var errors = new Dictionary<string, string[]>();

        if (string.IsNullOrWhiteSpace(request.Name))
            errors["name"] = ["Name is required."];
        else if (request.Name.Trim().Length > Asset.NameMaxLength)
            errors["name"] = [$"Name can't be longer than {Asset.NameMaxLength} characters."];

        // Matched against the names because Enum.TryParse also accepts numbers such as "3".
        if (string.IsNullOrWhiteSpace(request.Type))
            errors["type"] = ["Asset type is required."];
        else if (!Enum.GetNames<AssetType>().Contains(request.Type))
            errors["type"] = ["Choose a valid asset type."];

        if (request.Value is not { } value)
            errors["value"] = ["Value is required."];
        else if (value < 0)
            errors["value"] = ["Value can't be negative."];
        else if (value > Asset.MaxValue)
            errors["value"] = ["Value is too large."];
        else if (decimal.Round(value, 2) != value)
            errors["value"] = ["Value can't have more than 2 decimal places."];

        return errors.Count > 0 ? errors : null;
    }
}
