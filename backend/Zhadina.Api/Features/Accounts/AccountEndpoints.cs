using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Zhadina.Api.Data;
using Zhadina.Api.Infrastructure;

namespace Zhadina.Api.Features.Accounts;

public static class AccountEndpoints
{
    private static readonly HashSet<string> DashboardCards =
        ["net-worth", "assets", "debts", "savings", "investments", "earned"];

    public static IEndpointRouteBuilder MapAccountEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/accounts").RequireAuthorization();

        group.MapGet("/", List);
        group.MapPost("/", Create);
        group.MapPut("/order", SaveOrder);
        group.MapPut("/{id:guid}", Update);
        group.MapDelete("/{id:guid}", Delete);

        var dashboardOrder = app.MapGroup("/api/dashboard/card-order").RequireAuthorization();
        dashboardOrder.MapGet("/", GetDashboardOrder);
        dashboardOrder.MapPut("/", SaveDashboardOrder);

        return app;
    }

    private static async Task<Ok<List<AccountResponse>>> List(
        ClaimsPrincipal principal, AppDbContext db, bool displayOrder = false)
    {
        var userId = principal.UserId();
        var accounts = await db.Accounts
            .Where(a => a.UserId == userId)
            .OrderBy(a => a.CreatedAt)
            .ThenBy(a => a.Id)
            .Select(a => new AccountResponse(a.Id, a.Name, a.Type, a.Balance, a.Purpose))
            .ToListAsync();
        if (!displayOrder)
            return TypedResults.Ok(accounts);

        var savedIds = await db.AccountDisplayOrders
            .Where(o => o.UserId == userId)
            .Select(o => o.AccountIds)
            .SingleOrDefaultAsync();
        if (savedIds is null)
            return TypedResults.Ok(accounts);

        var positions = savedIds.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);
        return TypedResults.Ok(accounts.OrderBy(a => positions.GetValueOrDefault(a.Id, int.MaxValue)).ToList());
    }

    private static async Task<Results<NoContent, ValidationProblem>> SaveOrder(
        AccountOrderRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        var ids = request.AccountIds;
        if (ids is null || ids.Distinct().Count() != ids.Length ||
            await db.Accounts.CountAsync(a => a.UserId == userId && ids.Contains(a.Id)) != ids.Length)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["accountIds"] = ["The account list has changed. Reload the page and try again."],
            });
        }

        // A single upsert keeps simultaneous saves, including the first one, atomic.
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO "AccountDisplayOrders" ("UserId", "AccountIds")
            VALUES ({userId}, {ids})
            ON CONFLICT ("UserId") DO UPDATE SET "AccountIds" = EXCLUDED."AccountIds"
            """);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<string[]>> GetDashboardOrder(ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        var order = await db.AccountDisplayOrders.Where(o => o.UserId == userId)
            .Select(o => o.DashboardCardIds).SingleOrDefaultAsync();
        return TypedResults.Ok(order ?? []);
    }

    private static async Task<Results<NoContent, ValidationProblem>> SaveDashboardOrder(
        DashboardCardOrderRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        var cardIds = request.CardIds;
        if (cardIds is null || cardIds.Distinct().Count() != cardIds.Length ||
            cardIds.Any(id => !DashboardCards.Contains(id)))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["cardIds"] = ["Choose valid dashboard cards without duplicates."],
            });
        }

        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO "AccountDisplayOrders" ("UserId", "AccountIds", "DashboardCardIds")
            VALUES ({principal.UserId()}, ARRAY[]::uuid[], {cardIds})
            ON CONFLICT ("UserId") DO UPDATE SET "DashboardCardIds" = EXCLUDED."DashboardCardIds"
            """);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Created<AccountResponse>, ValidationProblem>> Create(
        AccountRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        if (Validate(request) is { } errors)
            return TypedResults.ValidationProblem(errors);

        var account = new Account
        {
            UserId = principal.UserId(),
            Name = request.Name!.Trim(),
            Type = Enum.Parse<AccountType>(request.Type!),
            Balance = request.Balance!.Value,
            Purpose = ParsePurpose(request.Purpose),
            CreatedAt = DateTimeOffset.UtcNow,
        };
        db.Accounts.Add(account);
        await db.SaveChangesAsync();

        return TypedResults.Created($"/api/accounts/{account.Id}", ToResponse(account));
    }

    private static async Task<Results<Ok<AccountResponse>, NotFound, ValidationProblem>> Update(
        Guid id, AccountRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        if (Validate(request) is { } errors)
            return TypedResults.ValidationProblem(errors);

        var account = await FindOwned(db, id, principal);
        if (account is null)
            return TypedResults.NotFound();

        account.Name = request.Name!.Trim();
        account.Type = Enum.Parse<AccountType>(request.Type!);
        account.Balance = request.Balance!.Value;
        account.Purpose = ParsePurpose(request.Purpose);
        await db.SaveChangesAsync();

        return TypedResults.Ok(ToResponse(account));
    }

    private static async Task<Results<NoContent, NotFound>> Delete(
        Guid id, ClaimsPrincipal principal, AppDbContext db)
    {
        var account = await FindOwned(db, id, principal);
        if (account is null)
            return TypedResults.NotFound();

        db.Accounts.Remove(account);
        await db.SaveChangesAsync();

        return TypedResults.NoContent();
    }

    // Another user's account answers exactly like a missing one, so ids can't be probed.
    private static Task<Account?> FindOwned(AppDbContext db, Guid id, ClaimsPrincipal principal)
    {
        var userId = principal.UserId();
        return db.Accounts.SingleOrDefaultAsync(a => a.Id == id && a.UserId == userId);
    }

    internal static AccountResponse ToResponse(Account account) =>
        new(account.Id, account.Name, account.Type, account.Balance, account.Purpose);

    // Only called after Validate, so the purpose is either missing or an exact member name.
    private static AccountPurpose ParsePurpose(string? purpose) =>
        purpose is null ? AccountPurpose.Spending : Enum.Parse<AccountPurpose>(purpose);

    private static Dictionary<string, string[]>? Validate(AccountRequest request)
    {
        var errors = new Dictionary<string, string[]>();

        if (string.IsNullOrWhiteSpace(request.Name))
            errors["name"] = ["Name is required."];
        else if (request.Name.Trim().Length > Account.NameMaxLength)
            errors["name"] = [$"Name can't be longer than {Account.NameMaxLength} characters."];

        // Matched against the names because Enum.TryParse also accepts numbers such as "3".
        if (string.IsNullOrWhiteSpace(request.Type))
            errors["type"] = ["Account type is required."];
        else if (!Enum.GetNames<AccountType>().Contains(request.Type))
            errors["type"] = ["Choose a valid account type."];

        // Left out means Spending. Anything sent must be an exact name, for the same reason as the type.
        // A credit card's balance is money owed, so it can't also count as savings or an investment.
        if (request.Purpose is { } purpose)
        {
            if (!Enum.GetNames<AccountPurpose>().Contains(purpose))
                errors["purpose"] = ["Choose savings, investment or neither."];
            else if (request.Type == nameof(AccountType.CreditCard) && purpose != nameof(AccountPurpose.Spending))
                errors["purpose"] = ["A credit card is money owed, so it can't be savings or an investment."];
        }

        if (request.Balance is not { } balance)
            errors["balance"] = ["Balance is required."];
        else if (Math.Abs(balance) > Account.MaxBalance)
            errors["balance"] = ["Balance is too large."];
        else if (decimal.Round(balance, 2) != balance)
            errors["balance"] = ["Balance can't have more than 2 decimal places."];

        return errors.Count > 0 ? errors : null;
    }
}
