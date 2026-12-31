using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Zhadina.Api.Data;
using Zhadina.Api.Infrastructure;

namespace Zhadina.Api.Features.Reset;

// Each reset runs in one database transaction, so it happens completely or not at all.
public static class ResetEndpoints
{
    public static IEndpointRouteBuilder MapResetEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/reset").RequireAuthorization();

        group.MapPost("/account", ResetAccount);
        group.MapPost("/settings", ResetSettings);

        return app;
    }

    // Deletes everything that counts towards net worth, and its history. Settings and categories stay.
    private static async Task<NoContent> ResetAccount(ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        await using var dbTransaction = await db.Database.BeginTransactionAsync();
        await LockUser(db, userId);

        // Transactions first, then accounts in id order: the order TransactionEndpoints takes its locks in.
        await db.Transactions.Where(t => t.UserId == userId).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync(
            $"""SELECT 1 FROM "Accounts" WHERE "UserId" = {userId} ORDER BY "Id" FOR UPDATE""");
        await db.Accounts.Where(a => a.UserId == userId).ExecuteDeleteAsync();
        await db.Assets.Where(a => a.UserId == userId).ExecuteDeleteAsync();

        await dbTransaction.CommitAsync();
        return TypedResults.NoContent();
    }

    // Puts back the settings and categories a new user starts with. Accounts, transactions and assets stay.
    private static async Task<NoContent> ResetSettings(ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        await using var dbTransaction = await db.Database.BeginTransactionAsync();
        await LockUser(db, userId);

        // No row reads as every setting at its default, so a setting added later is covered too.
        await db.UserSettings.Where(s => s.UserId == userId).ExecuteDeleteAsync();

        // Locked so a rename can't take a default's name in the meantime.
        var categories = await db.Categories
            .FromSql($"""SELECT * FROM "Categories" WHERE "UserId" = {userId} ORDER BY "Id" FOR UPDATE""")
            .ToListAsync();
        foreach (var standard in Category.Defaults(userId))
        {
            // Keep a category that already has the name, so its transactions stay linked to it.
            var existing = categories.Find(c =>
                c.Kind == standard.Kind && string.Equals(c.Name, standard.Name, StringComparison.OrdinalIgnoreCase));
            if (existing is null)
            {
                db.Categories.Add(standard);
            }
            else
            {
                existing.Name = standard.Name;
                categories.Remove(existing);
            }
        }

        // What's left isn't a default. The database clears the category of any transaction that used one.
        db.Categories.RemoveRange(categories);
        await db.SaveChangesAsync();

        await dbTransaction.CommitAsync();
        return TypedResults.NoContent();
    }

    // Makes a second reset wait for the first. Creating a category takes the same lock.
    private static Task LockUser(AppDbContext db, Guid userId) =>
        db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "AspNetUsers" WHERE "Id" = {userId} FOR NO KEY UPDATE""");
}
