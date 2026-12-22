{
  description = "za-hub: Zalo client tự build, nhiều máy dùng như 1";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  outputs = { nixpkgs, ... }:
    let
      forAll = f: nixpkgs.lib.genAttrs [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ]
        (s: f nixpkgs.legacyPackages.${s});
    in {
      devShells = forAll (pkgs: { default = pkgs.mkShell { packages = [ pkgs.nodejs_22 ]; }; });
    };
}
