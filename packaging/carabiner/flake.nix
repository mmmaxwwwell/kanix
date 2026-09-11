{
  description = "Kanix carabiner laser-engraving artwork generator (Puppeteer → B&W PDF + PNG)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs { inherit system; };
    in
    {
      devShells.${system}.default = pkgs.mkShell {
        buildInputs = [
          pkgs.nodejs_22
          pkgs.chromium
        ];

        shellHook = ''
          export PUPPETEER_SKIP_DOWNLOAD=1
          export PUPPETEER_EXECUTABLE_PATH="${pkgs.chromium}/bin/chromium"
        '';
      };
    };
}
