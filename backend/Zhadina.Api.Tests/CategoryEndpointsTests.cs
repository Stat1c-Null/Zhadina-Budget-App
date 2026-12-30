using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using Zhadina.Api.Data;
using Zhadina.Api.Features.Auth;

namespace Zhadina.Api.Tests;

public class CategoryEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Path = "/api/categories";
    private record CategoryDto(Guid Id, string Kind, string Name, int TransactionCount);

    private async Task<HttpClient> SignUp()
    {
        var client = factory.CreateClient();
        var result = await client.PostAsJsonAsync("/api/auth/sign-up",
            new CredentialsRequest($"user-{Guid.NewGuid():N}@example.com", "correct-horse-1"));
        result.EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<List<CategoryDto>> List(HttpClient client) =>
        (await client.GetFromJsonAsync<List<CategoryDto>>(Path))!;

    [Theory]
    [InlineData("GET")]
    [InlineData("POST")]
    [InlineData("PUT")]
    [InlineData("DELETE")]
    public async Task RequiresSignIn(string method)
    {
        var url = method is "PUT" or "DELETE" ? $"{Path}/{Guid.NewGuid()}" : Path;
        var request = new HttpRequestMessage(new HttpMethod(method), url);
        if (method is "POST" or "PUT")
            request.Content = JsonContent.Create(new { kind = "Expense", name = "Pets" });
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().SendAsync(request)).StatusCode);
    }

    [Fact]
    public async Task DefaultsAreIndependentAndUsersCannotChangeEachOthersCategories()
    {
        var owner = await SignUp();
        var other = await SignUp();
        var defaults = await List(owner);
        Assert.Equal(14, defaults.Count(c => c.Kind == "Expense"));
        Assert.Equal(7, defaults.Count(c => c.Kind == "Income"));
        Assert.Equal(2, defaults.Count(c => c.Name == "Gifts"));
        Assert.Empty(defaults.IntersectBy((await List(other)).Select(c => c.Id), c => c.Id));
        var url = $"{Path}/{defaults.First().Id}";
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(url, new { name = "Private" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync(url)).StatusCode);
        Assert.Equal(defaults, await List(owner));
    }

    [Fact]
    public async Task NamesAreTrimmedAndUniqueWithinKindIgnoringCase()
    {
        var client = await SignUp();
        var response = await client.PostAsJsonAsync(Path, new { kind = "Expense", name = "  Pets " });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var added = (await response.Content.ReadFromJsonAsync<CategoryDto>())!;
        Assert.Equal("Pets", added.Name);
        var duplicate = await client.PostAsJsonAsync(Path, new { kind = "Expense", name = "pETS" });
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        var income = await client.PostAsJsonAsync(Path, new { kind = "Income", name = "Pets" });
        Assert.Equal(HttpStatusCode.Created, income.StatusCode);
        var url = $"{Path}/{added.Id}";
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(url, new { name = "Gifts" })).StatusCode);
        var renamed = await client.PutAsJsonAsync(url, new { name = "  Vet " });
        Assert.Equal(added with { Name = "Vet" }, await renamed.Content.ReadFromJsonAsync<CategoryDto>());
        Assert.Contains(added with { Name = "Vet" }, await List(client));
    }

    [Theory]
    [InlineData("Transfer", "Pets", "kind")]
    [InlineData("0", "Pets", "kind")]
    [InlineData("Expense", "   ", "name")]
    [InlineData("Income", "1234567890123456789012345678901", "name")]
    public async Task RejectsInvalidCategories(string kind, string name, string field)
    {
        var response = await (await SignUp()).PostAsJsonAsync(Path, new { kind, name });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
    }

    [Fact]
    public async Task EnforcesLimitAcrossConcurrentRequests()
    {
        var client = await SignUp();
        for (var i = 21; i < 99; i++)
            (await client.PostAsJsonAsync(Path, new { kind = "Expense", name = $"Group {i}" })).EnsureSuccessStatusCode();
        var results = await Task.WhenAll(new[] { "Expense", "Income" }.Select(kind =>
            client.PostAsJsonAsync(Path, new { kind, name = "Pets" })));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.BadRequest);
        Assert.Equal(100, (await List(client)).Count);
    }

    [Fact]
    public async Task FailedDefaultInsertRollsBackTheUser()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE "Categories" ADD CONSTRAINT "TestFailInsert" CHECK (false) NOT VALID
            """);
        try
        {
            var email = $"user-{Guid.NewGuid():N}@example.com";
            var result = await factory.CreateClient().PostAsJsonAsync("/api/auth/sign-up",
                new CredentialsRequest(email, "correct-horse-1"));
            Assert.Equal(HttpStatusCode.InternalServerError, result.StatusCode);
            Assert.False(await db.Users.AnyAsync(u => u.Email == email));
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("""ALTER TABLE "Categories" DROP CONSTRAINT "TestFailInsert" """);
        }
    }
}

