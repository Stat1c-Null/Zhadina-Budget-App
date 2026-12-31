using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Xunit;
using Zhadina.Api.Features.Auth;

namespace Zhadina.Api.Tests;

public class ResetEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string AccountReset = "/api/reset/account";
    private const string SettingsReset = "/api/reset/settings";

    private record CategoryDto(Guid Id, string Kind, string Name, int TransactionCount);
    private record SettingsDto(decimal? PriorEarnings, bool IncludeCashInSavings);
    private record IdDto(Guid Id);
    private record AccountDto(Guid Id, decimal Balance);
    private record TransactionDto(Guid Id, Guid? CategoryId);

    private async Task<HttpClient> SignUp()
    {
        var client = factory.CreateClient();
        var result = await client.PostAsJsonAsync("/api/auth/sign-up",
            new CredentialsRequest($"user-{Guid.NewGuid():N}@example.com", "correct-horse-1"));
        result.EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<Guid> Post(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<IdDto>())!.Id;
    }

    private static Task<Guid> AddAccount(HttpClient client, string name = "Checking", string type = "Bank") =>
        Post(client, "/api/accounts", new { name, type, balance = 100m });

    private static async Task AddTransaction(HttpClient client, object body) =>
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/transactions", body)).StatusCode);

    private static Task AddExpense(HttpClient client, Guid accountId, Guid? categoryId = null) =>
        AddTransaction(client, new { kind = "Expense", accountId, amount = 10m, date = "2026-11-01", categoryId });

    private static async Task SaveSettings(HttpClient client) =>
        (await client.PutAsJsonAsync("/api/settings", new { priorEarnings = 500m, includeCashInSavings = true }))
            .EnsureSuccessStatusCode();

    private static async Task Reset(HttpClient client, string path) =>
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync(path, null)).StatusCode);

    private static async Task<List<T>> List<T>(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<List<T>>(path))!;

    private static Task<List<CategoryDto>> Categories(HttpClient client) => List<CategoryDto>(client, "/api/categories");

    private static async Task<SettingsDto> Settings(HttpClient client) =>
        (await client.GetFromJsonAsync<SettingsDto>("/api/settings"))!;

    [Theory]
    [InlineData(AccountReset)]
    [InlineData(SettingsReset)]
    public async Task RequiresSignIn(string path) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().PostAsync(path, null)).StatusCode);

    [Fact]
    public async Task Account_DeletesAccountsTransactionsAndAssets_AndKeepsSettingsAndCategories()
    {
        var client = await SignUp();
        var checking = await AddAccount(client);
        var card = await AddAccount(client, "Card", "CreditCard");
        await AddExpense(client, card);
        await AddTransaction(client, new
        {
            kind = "Transfer", accountId = checking, toAccountId = card, amount = 5m, date = "2026-11-01",
        });
        await Post(client, "/api/assets", new { name = "Car", type = "Vehicle", value = 9000m });
        await Post(client, "/api/categories", new { kind = "Expense", name = "Pets" });
        await SaveSettings(client);
        var categories = await Categories(client);

        await Reset(client, AccountReset);

        Assert.Empty(await List<JsonObject>(client, "/api/accounts"));
        Assert.Empty(await List<JsonObject>(client, "/api/transactions"));
        Assert.Empty(await List<JsonObject>(client, "/api/assets"));
        Assert.Equal(new SettingsDto(500m, true), await Settings(client));
        Assert.Equal(categories, await Categories(client));
        await AddAccount(client);
    }

    [Fact]
    public async Task Settings_RestoresDefaults_AndKeepsAccountsAndTransactions()
    {
        var client = await SignUp();
        var defaults = await Categories(client);
        Guid Id(string kind, string name) => defaults.Single(c => c.Kind == kind && c.Name == name).Id;
        var groceries = Id("Expense", "Groceries");
        var pets = await Post(client, "/api/categories", new { kind = "Expense", name = "Pets" });
        // A default's name in the other list is still a category the user added.
        await Post(client, "/api/categories", new { kind = "Income", name = "Travel" });
        (await client.PutAsJsonAsync($"/api/categories/{groceries}", new { name = "GROCERIES" })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync($"/api/categories/{Id("Expense", "Dining")}", new { name = "Food" })).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/categories/{Id("Income", "Salary")}")).EnsureSuccessStatusCode();
        var account = await AddAccount(client);
        await AddExpense(client, account, groceries);
        await AddExpense(client, account, pets);
        await SaveSettings(client);

        await Reset(client, SettingsReset);

        Assert.Equal(new SettingsDto(null, false), await Settings(client));
        var after = await Categories(client);
        Assert.Equal(defaults.Select(c => (c.Kind, c.Name)), after.Select(c => (c.Kind, c.Name)));
        Assert.Equal(new CategoryDto(groceries, "Expense", "Groceries", 1), after.Single(c => c.Name == "Groceries"));
        var transactions = await List<TransactionDto>(client, "/api/transactions");
        Assert.Equal(2, transactions.Count);
        Assert.Single(transactions, t => t.CategoryId == groceries);
        Assert.Single(transactions, t => t.CategoryId is null);
        Assert.Equal(new AccountDto(account, 80m), Assert.Single(await List<AccountDto>(client, "/api/accounts")));
    }

    [Fact]
    public async Task Resets_LeaveOtherUsersAlone()
    {
        var other = await SignUp();
        await AddExpense(other, await AddAccount(other));
        await Post(other, "/api/assets", new { name = "Car", type = "Vehicle", value = 9000m });
        await Post(other, "/api/categories", new { kind = "Expense", name = "Pets" });
        await SaveSettings(other);
        var categories = await Categories(other);

        var client = await SignUp();
        await Reset(client, AccountReset);
        await Reset(client, SettingsReset);

        Assert.Single(await List<JsonObject>(other, "/api/accounts"));
        Assert.Single(await List<JsonObject>(other, "/api/transactions"));
        Assert.Single(await List<JsonObject>(other, "/api/assets"));
        Assert.Equal(categories, await Categories(other));
        Assert.Equal(new SettingsDto(500m, true), await Settings(other));
    }

    [Theory]
    [InlineData(AccountReset)]
    [InlineData(SettingsReset)]
    public async Task ResettingTwiceAtOnce_Succeeds(string path)
    {
        var client = await SignUp();
        await AddExpense(client, await AddAccount(client));
        await SaveSettings(client);
        foreach (var category in (await Categories(client)).Take(5))
            (await client.DeleteAsync($"/api/categories/{category.Id}")).EnsureSuccessStatusCode();

        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Reset(client, path)));

        Assert.Equal(path == SettingsReset ? 21 : 16, (await Categories(client)).Count);
    }
}
