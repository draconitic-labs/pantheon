#!/usr/bin/env bash
# Pack Pantheon 3D into a .deb and an .rpm, laid out as the 0.2.0 packages were: the window
# in /usr/bin, the catalogs, fonts and web edition in /usr/share/pantheon, the licences in
# /usr/share/doc/pantheon-3d. Only files Git tracks go in, so a checkout's downloads stay out.
# The window opens WebKitGTK when it starts instead of linking it, so the packages name it.
#
#   packaging/package-pantheon-3d.sh OUT_DIR
#
# Build first (CARGO_TARGET_DIR=target-3d cargo build --release --manifest-path
# src-tauri/Cargo.toml) and write src-tauri/THIRD-PARTY-LICENSES.html with cargo-about, as the
# release workflow does. Needs dpkg-deb and rpmbuild.
set -euo pipefail

repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
out="$(mkdir -p "$1" && cd -- "$1" && pwd)"
binary="${CARGO_TARGET_DIR:-$repo/target-3d}/release/pantheon-3d"
licences="$repo/src-tauri/THIRD-PARTY-LICENSES.html"
version="$(sed -n 's/^version = "\(.*\)"$/\1/p' "$repo/src-tauri/Cargo.toml" | head -n 1)"
maintainer="$(sed -n 's/^authors = \["\(.*\)"\]$/\1/p' "$repo/src-tauri/Cargo.toml" | head -n 1)"
homepage="https://github.com/draconitic-labs/pantheon"
summary="Free-flight universe explorer, from the ground to the cosmic web"
description="Pantheon 3D shows the universe in true 3D in a native window, from a planet's surface out to the cosmic web, with real catalogs and JPL kernels where they exist and on-screen labels where they don't. The star, exoplanet and coastline catalogs are included. /usr/share/pantheon/tools/fetch_data.py downloads planet maps, spacecraft tracks and JPL kernels into ~/.local/share/pantheon."

for need in "$binary" "$licences"; do
  [ -s "$need" ] || { echo "$need is missing; see the top of this script" >&2; exit 1; }
done

work="$(mktemp -d)"
trap 'rm -r -- "$work"' EXIT
tree="$work/tree"
share="$tree/usr/share"

install -D -m 755 "$binary" "$tree/usr/bin/pantheon-3d"
sed -e 's/{{exec}}/pantheon-3d/g' -e 's/{{icon}}/pantheon-3d/g' "$repo/src-tauri/packaging/pantheon-3d.desktop" \
  | install -D -m 644 /dev/stdin "$share/applications/pantheon-3d.desktop"
install -D -m 644 "$repo/assets/icon-3d.png" "$share/icons/hicolor/256x256/apps/pantheon-3d.png"
mkdir -p "$share/pantheon"
git -C "$repo" ls-files -z -- assets pantheon-web | (cd "$repo" && xargs -0 cp --parents -t "$share/pantheon")
install -D -m 644 "$repo/tools/fetch_data.py" "$share/pantheon/tools/fetch_data.py"
for doc in "$repo/LICENSE" "$repo/NOTICE" "$licences"; do
  install -D -m 644 "$doc" "$share/doc/pantheon-3d/$(basename "$doc")"
done
find "$tree" -type d -exec chmod 755 {} +
find "$share" -type f -exec chmod 644 {} +
chmod 755 "$share/pantheon/tools/fetch_data.py"

# .deb
deb="$work/deb"
cp -a "$tree" "$deb"
mkdir -p "$deb/DEBIAN"
cat >"$deb/DEBIAN/control" <<CONTROL
Package: pantheon-3d
Version: $version
Architecture: amd64
Installed-Size: $(du -sk "$tree" | cut -f1)
Maintainer: $maintainer
Priority: optional
Homepage: $homepage
Depends: libwebkit2gtk-4.1-0, libgtk-3-0
Description: $summary
 $description
CONTROL
(cd "$deb" && find usr -type f -print0 | sort -z | xargs -0 md5sum >DEBIAN/md5sums)
dpkg-deb --root-owner-group --build "$deb" "$out/pantheon-3d_${version}_amd64.deb" >/dev/null

# .rpm
cat >"$work/pantheon-3d.spec" <<SPEC
Name: pantheon-3d
Version: $version
Release: 1
Summary: $summary
License: MIT
URL: $homepage
BuildArch: x86_64
Requires: libwebkit2gtk-4.1.so.0()(64bit)
Requires: libgtk-3.so.0()(64bit)
%global debug_package %{nil}
%global __os_install_post %{nil}

%description
$description

%install
cp -a "$tree/." %{buildroot}/

%files
/usr/bin/pantheon-3d
/usr/share/applications/pantheon-3d.desktop
/usr/share/icons/hicolor/256x256/apps/pantheon-3d.png
/usr/share/pantheon
/usr/share/doc/pantheon-3d
SPEC
rpmbuild -bb --quiet --define "source_date_epoch_from_changelog 0" --define "_topdir $work/rpm" \
  --define "_rpmdir $out" --define "_build_name_fmt %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" \
  "$work/pantheon-3d.spec"

ls -l "$out"/pantheon-3d*"$version"*
