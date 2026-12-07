using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Xunit;
using Zhadina.Api.Features.Auth;

namespace Zhadina.Api.Tests;

public class AssetEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string BasePath = "/api/assets";

    // Declared here rather than reusing the API's type so these tests pin the JSON contract the frontend relies on.
    private record AssetDto(Guid Id, string Name, string Type, decimal Value);

    private async Task<HttpClient> SignedInClient()
    {
        var client = factory.CreateClient();
        var signUp = await client.PostAsJsonAsync(
            "/api/auth/sign-up",
            new CredentialsRequest($"user-{Guid.NewGuid():N}@example.com", "correct-horse-1"));
        signUp.EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<AssetDto> Create(HttpClient client, string name, decimal value, string type = "Vehicle")
    {
        var response = await client.PostAsJsonAsync(BasePath, new { name, type, value });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AssetDto>())!;
    }

    private static async Task<List<AssetDto>> List(HttpClient client) =>
        (await client.GetFromJsonAsync<List<AssetDto>>(BasePath))!;

    [Theory]
    [InlineData("GET", BasePath)]
    [InlineData("POST", BasePath)]
    [InlineData("PUT", BasePath + "/00000000-0000-0000-0000-000000000001")]
    [InlineData("DELETE", BasePath + "/00000000-0000-0000-0000-000000000001")]
    public async Task Endpoints_RequireSignIn(string method, string path)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (method is "POST" or "PUT")
            request.Content = JsonContent.Create(new { name = "Car", type = "Vehicle", value = 1m });

        var response = await factory.CreateClient().SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task List_IsEmptyForANewUser()
    {
        Assert.Empty(await List(await SignedInClient()));
    }

    [Fact]
    public async Task Create_PersistsTheAsset_AndListReturnsItInCreationOrder()
    {
        var client = await SignedInClient();

        var first = await Create(client, "House", 410_000.50m, "RealEstate");
        var second = await Create(client, "Car", 19_700m);

        Assert.Equal([first, second], await List(client));
        Assert.Equal("House", first.Name);
        Assert.Equal("RealEstate", first.Type);
        Assert.Equal(410_000.50m, first.Value);
    }

    [Fact]
    public async Task Create_TrimsTheName()
    {
        var asset = await Create(await SignedInClient(), "  Car  ", 1m);

        Assert.Equal("Car", asset.Name);
    }

    [Fact]
    public async Task Create_AcceptsTheSmallestAndLargestAllowedValues()
    {
        var client = await SignedInClient();
        var name = new string('x', 100);

        await Create(client, name, 0m);
        await Create(client, name, 999_999_999_999.99m);

        Assert.Equal([0m, 999_999_999_999.99m], (await List(client)).Select(a => a.Value));
    }

    [Theory]
    [InlineData(null, 10.0, "name")]
    [InlineData("   ", 10.0, "name")]
    [InlineData("Car", null, "value")]
    [InlineData("Car", -0.01, "value")]
    [InlineData("Car", 12.345, "value")]
    [InlineData("Car", 1000000000000.0, "value")]
    public async Task Create_InvalidInput_ReturnsAFieldError(string? name, double? value, string field)
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(BasePath, new { name, type = "Vehicle", value });

        await AssertFieldError(response, field);
        Assert.Empty(await List(client));
    }

    [Fact]
    public async Task Create_NameOverTheLimit_ReturnsAFieldError()
    {
        var response = await (await SignedInClient()).PostAsJsonAsync(
            BasePath, new { name = new string('x', 101), type = "Vehicle", value = 1m });

        await AssertFieldError(response, "name");
    }

    [Theory]
    [InlineData("Vehicle")]
    [InlineData("RealEstate")]
    [InlineData("Electronics")]
    [InlineData("Furniture")]
    [InlineData("Jewelry")]
    [InlineData("Collectibles")]
    [InlineData("Other")]
    public async Task Create_StoresEachAssetType(string type)
    {
        var client = await SignedInClient();

        var asset = await Create(client, "Thing", 1m, type);

        Assert.Equal(type, asset.Type);
        Assert.Equal([asset], await List(client));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    [InlineData("Spaceship")]
    [InlineData("vehicle")] // Names match exactly, since the frontend always sends the exact name.
    [InlineData("3")] // Enum.TryParse would accept a member number like this one.
    public async Task Create_InvalidType_ReturnsAFieldError(string? type)
    {
        var client = await SignedInClient();

        var response = await client.PostAsJsonAsync(BasePath, new { name = "Car", type, value = 1m });

        await AssertFieldError(response, "type");
        Assert.Empty(await List(client));
    }

    [Fact]
    public async Task Update_ChangesNameTypeAndValue()
    {
        var client = await SignedInClient();
        var asset = await Create(client, "Car", 19_700m);

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{asset.Id}", new { name = " Gaming PC ", type = "Electronics", value = 1_500.25m });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var expected = new AssetDto(asset.Id, "Gaming PC", "Electronics", 1_500.25m);
        Assert.Equal(expected, await response.Content.ReadFromJsonAsync<AssetDto>());
        Assert.Equal([expected], await List(client));
    }

    [Theory]
    [InlineData("", "Vehicle", 5.0, "name")]
    [InlineData("Car", "Nope", 5.0, "type")]
    [InlineData("Car", "Vehicle", -5.0, "value")]
    public async Task Update_InvalidInput_ReturnsAFieldError_AndKeepsTheOldValues(
        string name, string type, double value, string field)
    {
        var client = await SignedInClient();
        var asset = await Create(client, "Car", 10m);

        var response = await client.PutAsJsonAsync($"{BasePath}/{asset.Id}", new { name, type, value });

        await AssertFieldError(response, field);
        Assert.Equal([asset], await List(client));
    }

    [Fact]
    public async Task Update_UnknownAsset_Returns404()
    {
        var client = await SignedInClient();
        var asset = await Create(client, "Car", 1m);

        var response = await client.PutAsJsonAsync(
            $"{BasePath}/{Guid.NewGuid()}", new { name = "Boat", type = "Vehicle", value = 2m });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal([asset], await List(client));
    }

    [Fact]
    public async Task Delete_RemovesOnlyThatAsset()
    {
        var client = await SignedInClient();
        var removed = await Create(client, "Sold", 1m);
        var kept = await Create(client, "Kept", 2m);

        var response = await client.DeleteAsync($"{BasePath}/{removed.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal([kept], await List(client));
    }

    [Fact]
    public async Task Delete_UnknownAsset_Returns404()
    {
        var client = await SignedInClient();
        var asset = await Create(client, "Car", 1m);

        var response = await client.DeleteAsync($"{BasePath}/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal([asset], await List(client));
    }

    [Fact]
    public async Task List_NeverShowsAnotherUsersAssets()
    {
        var owner = await SignedInClient();
        await Create(owner, "Private", 1m);

        Assert.Empty(await List(await SignedInClient()));
    }

    [Fact]
    public async Task Update_AnotherUsersAsset_Returns404_AndChangesNothing()
    {
        var owner = await SignedInClient();
        var asset = await Create(owner, "Private", 1m);
        var stranger = await SignedInClient();

        var response = await stranger.PutAsJsonAsync(
            $"{BasePath}/{asset.Id}", new { name = "Hacked", type = "Other", value = 0m });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal([asset], await List(owner));
    }

    [Fact]
    public async Task Delete_AnotherUsersAsset_Returns404_AndKeepsIt()
    {
        var owner = await SignedInClient();
        var asset = await Create(owner, "Private", 1m);
        var stranger = await SignedInClient();

        var response = await stranger.DeleteAsync($"{BasePath}/{asset.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal([asset], await List(owner));
    }

    private static async Task AssertFieldError(HttpResponseMessage response, string field)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Equal([field], problem!.Errors.Keys);
    }
}
