using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Zhadina.Api.Data;
using Zhadina.Api.Infrastructure;

namespace Zhadina.Api.Features.Categories;

public record CreateCategoryRequest(string? Kind, string? Name);
public record RenameCategoryRequest(string? Name);
public record CategoryResponse(Guid Id, TransactionKind Kind, string Name, int TransactionCount);

public static class CategoryEndpoints
{
    public static IEndpointRouteBuilder MapCategoryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/categories").RequireAuthorization();
        group.MapGet("/", List);
        group.MapPost("/", Create);
        group.MapPut("/{id:guid}", Rename);
        group.MapDelete("/{id:guid}", Delete);
        return app;
    }

    private static IQueryable<CategoryResponse> WithCounts(IQueryable<Category> categories, AppDbContext db) =>
        categories.Select(c => new CategoryResponse(c.Id, c.Kind, c.Name,
                db.Transactions.Count(t => t.CategoryId == c.Id)));

    private static async Task<Ok<List<CategoryResponse>>> List(ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        var categories = db.Categories.Where(c => c.UserId == userId)
            .OrderBy(c => c.Kind).ThenBy(c => c.Name.ToLower());
        return TypedResults.Ok(await WithCounts(categories, db).ToListAsync());
    }

    private static async Task<Results<Created<CategoryResponse>, ValidationProblem>> Create(
        CreateCategoryRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        if (request.Kind is not ("Expense" or "Income"))
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["kind"] = ["Choose expense or income."] });

        var userId = principal.UserId();
        await using var transaction = await db.Database.BeginTransactionAsync();
        // Serialize creates per user so simultaneous requests can't exceed the limit.
        await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "AspNetUsers" WHERE "Id" = {userId} FOR NO KEY UPDATE""");
        if (await db.Categories.CountAsync(c => c.UserId == userId) >= Category.MaxPerUser)
            return NameError($"You can have up to {Category.MaxPerUser} categories.");

        var category = new Category { UserId = userId, Kind = Enum.Parse<TransactionKind>(request.Kind), Name = "" };
        db.Categories.Add(category);
        if (await SaveName(db, category, request.Name) is { } error)
            return error;

        await transaction.CommitAsync();
        return TypedResults.Created($"/api/categories/{category.Id}",
            new CategoryResponse(category.Id, category.Kind, category.Name, 0));
    }

    private static async Task<Results<Ok<CategoryResponse>, ValidationProblem, NotFound>> Rename(
        Guid id, RenameCategoryRequest request, ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        var owned = db.Categories.Where(c => c.Id == id && c.UserId == userId);
        var category = await owned.SingleOrDefaultAsync();
        if (category is null)
            return TypedResults.NotFound();

        if (await SaveName(db, category, request.Name) is { } error)
            return error;

        var updated = await WithCounts(owned, db).SingleOrDefaultAsync();
        return updated is null ? TypedResults.NotFound() : TypedResults.Ok(updated);
    }

    private static async Task<Results<NoContent, NotFound>> Delete(Guid id, ClaimsPrincipal principal, AppDbContext db)
    {
        var userId = principal.UserId();
        var deleted = await db.Categories.Where(c => c.Id == id && c.UserId == userId).ExecuteDeleteAsync();
        return deleted == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }

    private static ValidationProblem NameError(string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["name"] = [message] });

    private static async Task<ValidationProblem?> SaveName(AppDbContext db, Category category, string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            return NameError("Name is required.");
        category.Name = name.Trim();
        if (category.Name.Length > Category.NameMaxLength)
            return NameError($"Name can't be longer than {Category.NameMaxLength} characters.");

        try
        {
            await db.SaveChangesAsync();
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return NameError("This category was deleted. Reload to see the latest list.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_Categories_UserId_Kind_Name" })
        {
            return NameError("You already have a category with this name in this list.");
        }
    }
}

