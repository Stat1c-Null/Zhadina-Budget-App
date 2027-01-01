using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Xunit;
using Zhadina.Api.Features.Auth;

namespace Zhadina.Api.Tests;

public class AccountEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string BasePath = "/api/accounts";

    // Declared here rather than reusing the API's type so these tests pin the JSON contract the frontend relies on.
    private record AccountDto(Guid Id, string Name, string Type, decimal Balance, string Purpose);

    private async Task<HttpClient> SignedInClient()
    {
        var client = factory.CreateClient();
        var signUp = await client.PostAsJsonAsync(
            "/api/auth/sign-up",
            new CredentialsRequest($"user-{Guid.NewGuid():N}@example.com", "correct-horse-1"));
        signUp.EnsureSuccessStatusCode();
        return client;
    }

    // A null purpose is sent as JSON null, which the API treats like a missing field.
    private static async Task<AccountDto> Create(
        HttpClient client, string name, decimal balance, string type = "Bank", string? purpose = null)
    {
        var response = await client.PostAsJsonAsync(BasePath, new { name, type, balance, purpose });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AccountDto>())!;
    }

    private static async Task<List<AccountDto>> List(HttpClient client) =>
        (await client.GetFromJsonAsync<List<AccountDto>>(BasePath))!;

    [Theory]
    [InlineData("GET", BasePath)]
    [InlineData("POST", BasePath)]
    [InlineData("PUT", BasePath + "/order")]
    [InlineData("PUT", BasePath + "/00000000-0000-0000-0000-000000000001")]
    [InlineData("DELETE", BasePath + "/00000000-0000-0000-0000-000000000001")]
    public async Task Endpoints_RequireSignIn(string method, string path)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (method is "POST" or "PUT")
            request.Content = JsonContent.Create(new { name = "Checking", type = "Bank", balance = 1m });

        var response = await factory.CreateClient().SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task List_IsEmptyForANewUser()
    {
        Assert.Empty(await List(await SignedInClient()));
    }

    [Fact]
    public async Task Create_PersistsTheAccount_AndListReturnsItInCreationOrder()
    {
        var client = await SignedInClient();

        var first = await Create(client, "Checking", 1234.50m);
        var second = await Create(client, "Savings", 0m);

        Assert.Equal([first, second], await List(client));
        Assert.Equal("Checking", first.Name);
        Assert.Equal(1234.50m, first.Balance);
    }

    [Fact]
    public async Task DisplayOrder_PersistsForTheOwner_WhenAccountsAreAddedOrDeleted()
    {
        var client = await SignedInClient();
        var otherClient = await SignedInClient();
        var first = await Create(client, "Checking", 10m);
        var second = await Create(client, "Savings", 20m);
        var foreign = await Create(otherClient, "Private", 30m);
        const string orderedPath = BasePath + "?displayOrder=true";

        var save = await client.PutAsJsonAsync(BasePath + "/order", new { accountIds = new[] { second.Id, first.Id } });
        Assert.Equal(HttpStatusCode.NoContent, save.StatusCode);

        var invalid = await client.PutAsJsonAsync(BasePath + "/order", new { accountIds = new[] { foreign.Id } });
        await AssertFieldError(invalid, "accountIds");
        var duplicate = await client.PutAsJsonAsync(BasePath + "/order", new { accountIds = new[] { first.Id, first.Id } });
        await AssertFieldError(duplicate, "accountIds");

        Assert.Equal([second, first], await client.GetFromJsonAsync<List<AccountDto>>(orderedPath));
        Assert.Equal([first, second], await List(client));
        Assert.Equal([foreign], await otherClient.GetFromJsonAsync<List<AccountDto>>(orderedPath));

        var third = await Create(client, "Cash", 5m);
        (await client.DeleteAsync($"{BasePath}/{first.Id}")).EnsureSuccessStatusCode();
        Assert.Equal([second, third], await client.GetFromJsonAsync<List<AccountDto>>(orderedPath));
    }

    [Fact]
    public async Task DashboardCardOrder_IsPrivate_AndIndependentOfAccountOrder()
    {
        const string dashboardPath = "/api/dashboard/card-order";
        const string accountsPath = BasePath + "?displayOrder=true";
        var client = await SignedInClient();
        var other = await SignedInClient();
        var first = await Create(client, "Checking", 10m);
        var second = await Create(client, "Savings", 20m);

        Assert.Empty((await client.GetFromJsonAsync<string[]>(dashboardPath))!);
        var dashboardOrder = new[] { "earned", "savings", "assets", "debts", "investments", "net-worth" };
        (await client.PutAsJsonAsync(dashboardPath, new { cardIds = dashboardOrder })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync(BasePath + "/order", new { accountIds = new[] { second.Id, first.Id } }))
            .EnsureSuccessStatusCode();

        Assert.Equal(dashboardOrder, await client.GetFromJsonAsync<string[]>(dashboardPath));
        Assert.Empty((await other.GetFromJsonAsync<string[]>(dashboardPath))!);
        var invalid = await client.PutAsJsonAsync(dashboardPath, new { cardIds = new[] { "unknown" } });
        await AssertFieldError(invalid, "cardIds");
        (await client.PutAsJsonAsync(dashboardPath, new { cardIds = dashboardOrder.Reverse().ToArray() }))
            .EnsureSuccessStatusCode();
        Assert.Equal([second, first], await client.GetFromJsonAsync<List<AccountDto>>(accountsPath));
    }

    [Fact]
    public async Task Create_TrimsTheName()
    {
        var account = await Create(await SignedInClient(), "  Checking  ", 1m);

        Assert.Equal("Checking", account.Name);
    }

    [Fact]
    public async Task Create_AllowsAnOverdrawnBalance()
    {
        var account = await Create(await SignedInClient(), "Overdraft", -250.75m);

        Assert.Equal(-250.75m, account.Balance);
    }

    [Fact]
    public async Task Create_AcceptsTheLargestAllowedValues()
    {
        var client = await SignedInClient();
        var name = new string('x', 100);

        await Create(client, name, 999_999_999_999.99m);
        await Create(client, name, -999_999_999_999.99m);

        var balances = (await List(client)).Select(a => a.Balance);
        Assert.Equal([999_999_999_999.99m, -999_999_999_999.99m], balances);
    }

    [Theory]
    [InlineData(null, 10.0, "name")]
    [InlineData("   ", 10.0, "name")]
    [InlineData("Checking", null, "balance")]
    [InlineData("Checking", 12.345, "balance")]
    [InlineData("Checking", 1000000000000.0, "balance")]
    [InlineData("Checking", -1000000000000.0, "balance")]
    public async Task Create_InvalidInput_ReturnsAFieldError(string? name, double? balance, string field)
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(BasePath, new { name, type = "Bank", balance });

        await AssertFieldError(response, field);
        Assert.Empty(await List(client));
    }

    [Theory]
    [InlineData("Bank")]
    [InlineData("Cash")]
    [InlineData("Investment")]
    [InlineData("RothIra")]
    [InlineData("TraditionalIra")]
    [InlineData("Retirement401k")]
    [InlineData("CreditCard")]
    [InlineData("Other")]
    public async Task Create_StoresEachAccountType(string type)
    {
        var client = await SignedInClient();

        var account = await Create(client, "Account", 1m, type);

        Assert.Equal(type, account.Type);
        Assert.Equal([account], await List(client));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    [InlineData("Savings bond")]
    [InlineData("bank")] // Names match exactly, since the frontend always sends the exact name.
    [InlineData("3")] // Enum.TryParse would accept a member number like this one.
    public async Task Create_InvalidType_ReturnsAFieldError(string? type)
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(BasePath, new { name = "Checking", type, balance = 1m });

        await AssertFieldError(response, "type");
        Assert.Empty(await List(client));
    }

    [Fact]
    public async Task Update_InvalidType_ReturnsAFieldError_AndKeepsTheOldType()
    {
        var client = await SignedInClient();
        var account = await Create(client, "Roth", 10m, "RothIra");

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{account.Id}", new { name = "Roth", type = "Nope", balance = 10m });

        await AssertFieldError(response, "type");
        Assert.Equal([account], await List(client));
    }

    [Theory]
    [InlineData("Savings")]
    [InlineData("Investment")]
    public async Task Create_CreditCardMarkedAsSavingsOrInvestment_ReturnsAFieldError(string purpose)
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(
            BasePath, new { name = "Visa", type = "CreditCard", balance = 500m, purpose });

        await AssertFieldError(response, "purpose");
        Assert.Empty(await List(client));
    }

    [Theory]
    [InlineData("Spending")]
    [InlineData(null)]
    public async Task Create_CreditCardAsSpending_IsAllowed(string? purpose)
    {
        var account = await Create(await SignedInClient(), "Visa", 500m, "CreditCard", purpose);

        Assert.Equal("Spending", account.Purpose);
    }

    [Fact]
    public async Task Update_SavingsAccountToACreditCardStillMarkedSavings_ReturnsAFieldError_AndKeepsIt()
    {
        var client = await SignedInClient();
        var account = await Create(client, "Rainy day", 100m, purpose: "Savings");

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{account.Id}", new { name = "Rainy day", type = "CreditCard", balance = 100m, purpose = "Savings" });

        await AssertFieldError(response, "purpose");
        Assert.Equal([account], await List(client));
    }

    [Fact]
    public async Task Create_NameOverTheLimit_ReturnsAFieldError()
    {
        var response = await (await SignedInClient()).PostAsJsonAsync(
            BasePath, new { name = new string('x', 101), type = "Bank", balance = 1m });

        await AssertFieldError(response, "name");
    }

    [Fact]
    public async Task Create_WithoutAPurpose_MakesASpendingAccount()
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(BasePath, new { name = "Checking", type = "Bank", balance = 1m });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("Spending", (await response.Content.ReadFromJsonAsync<AccountDto>())!.Purpose);
        Assert.Equal("Spending", (await List(client)).Single().Purpose);
    }

    [Theory]
    [InlineData("Spending")]
    [InlineData("Savings")]
    [InlineData("Investment")]
    public async Task Create_StoresEachPurpose(string purpose)
    {
        var client = await SignedInClient();

        var account = await Create(client, "Account", 1m, purpose: purpose);

        Assert.Equal(purpose, account.Purpose);
        Assert.Equal([account], await List(client));
    }

    [Theory]
    [InlineData("")]
    [InlineData("savings")] // Names match exactly, like the type.
    [InlineData("SavingsAndInvestment")]
    [InlineData("1")] // Enum.TryParse would accept a member number like this one.
    public async Task Create_InvalidPurpose_ReturnsAFieldError(string purpose)
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(
            BasePath, new { name = "Checking", type = "Bank", balance = 1m, purpose });

        await AssertFieldError(response, "purpose");
        Assert.Empty(await List(client));
    }

    [Fact]
    public async Task Update_ChangesNameTypeBalanceAndPurpose()
    {
        var client = await SignedInClient();
        var account = await Create(client, "Checking", 10m);

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{account.Id}",
            new { name = " Everyday ", type = "Cash", balance = 99.99m, purpose = "Savings" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var expected = new AccountDto(account.Id, "Everyday", "Cash", 99.99m, "Savings");
        Assert.Equal(expected, await response.Content.ReadFromJsonAsync<AccountDto>());
        Assert.Equal([expected], await List(client));
    }

    // PUT replaces the whole account, so leaving the purpose out clears it back to Spending.
    [Fact]
    public async Task Update_WithoutAPurpose_MakesItASpendingAccount()
    {
        var client = await SignedInClient();
        var account = await Create(client, "Brokerage", 10m, "Investment", "Investment");

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{account.Id}", new { name = "Brokerage", type = "Investment", balance = 10m });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal([account with { Purpose = "Spending" }], await List(client));
    }

    [Fact]
    public async Task Update_InvalidPurpose_ReturnsAFieldError_AndKeepsTheOldPurpose()
    {
        var client = await SignedInClient();
        var account = await Create(client, "Rainy day", 10m, purpose: "Savings");

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{account.Id}", new { name = "Rainy day", type = "Bank", balance = 10m, purpose = "Both" });

        await AssertFieldError(response, "purpose");
        Assert.Equal([account], await List(client));
    }

    [Fact]
    public async Task Update_InvalidInput_ReturnsAFieldError_AndKeepsTheOldValues()
    {
        var client = await SignedInClient();
        var account = await Create(client, "Checking", 10m);

        var response = await client.PutAsJsonAsync($"{BasePath}/{account.Id}", new { name = "", type = "Bank", balance = 5m });

        await AssertFieldError(response, "name");
        Assert.Equal([account], await List(client));
    }

    [Fact]
    public async Task Update_UnknownAccount_Returns404()
    {
        var response = await (await SignedInClient()).PutAsJsonAsync(
            $"{BasePath}/{Guid.NewGuid()}", new { name = "Checking", type = "Bank", balance = 1m });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Delete_RemovesTheAccount()
    {
        var client = await SignedInClient();
        var removed = await Create(client, "Old", 1m);
        var kept = await Create(client, "Kept", 2m);

        var response = await client.DeleteAsync($"{BasePath}/{removed.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal([kept], await List(client));
    }

    [Fact]
    public async Task Delete_UnknownAccount_Returns404()
    {
        var response = await (await SignedInClient()).DeleteAsync($"{BasePath}/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task List_NeverShowsAnotherUsersAccounts()
    {
        var owner = await SignedInClient();
        await Create(owner, "Private", 1m);

        Assert.Empty(await List(await SignedInClient()));
    }

    [Fact]
    public async Task Update_AnotherUsersAccount_Returns404_AndChangesNothing()
    {
        var owner = await SignedInClient();
        var account = await Create(owner, "Private", 1m);
        var stranger = await SignedInClient();

        var response = await stranger.PutAsJsonAsync(
            $"{BasePath}/{account.Id}", new { name = "Hacked", type = "Bank", balance = 0m });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal([account], await List(owner));
    }

    [Fact]
    public async Task Delete_AnotherUsersAccount_Returns404_AndKeepsIt()
    {
        var owner = await SignedInClient();
        var account = await Create(owner, "Private", 1m);
        var stranger = await SignedInClient();

        var response = await stranger.DeleteAsync($"{BasePath}/{account.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal([account], await List(owner));
    }

    private static async Task AssertFieldError(HttpResponseMessage response, string field)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Equal([field], problem!.Errors.Keys);
    }
}
