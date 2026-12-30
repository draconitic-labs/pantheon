# Pantheon

Start at Earth and zoom out past the Moon, the planets and the edge of the solar wind. Keep going to reach the nearest stars, the Milky Way, the Local Group and the cosmic web. One continuous map spans about 19 orders of magnitude.

**[Open it in the browser](https://draconitic.com/pantheon)**, on a phone or a computer. Give it a birthday and it shows [how far that day's light has gone](https://draconitic.com/pantheon#born=1991-03-14). Its source is in [`online/`](online).

The **atlas** uses a native Rust renderer for the map, simulations and image exports. **Pantheon 3D** lets you fly through the same data in a separate window. Both label the sources and approximations behind what you see.

![Earth, with the real sky behind it](docs/screenshots/earth.jpg)

| | |
|---|---|
| ![Saturn](docs/screenshots/saturn.jpg) | ![The Sun](docs/screenshots/sun.jpg) |
| ![The nearest stars](docs/screenshots/stars.jpg) | ![The Milky Way](docs/screenshots/milkyway.jpg) |
| ![The Local Group](docs/screenshots/localgroup.jpg) | ![The cosmic web](docs/screenshots/cosmic.jpg) |

## Download

Choose a file from [GitHub Releases](https://github.com/draconitic-labs/pantheon/releases). The examples below use v0.2.0. Check your download against `SHA256SUMS` before running it. The Linux packages target x86_64 and build on Ubuntu 22.04.

| Download | What you get |
| --- | --- |
| `pantheon-0.2.0-linux-x86_64.tar.gz` | Atlas, command line, catalogues, fonts, data downloader and menu installer |
| `pantheon-0.2.0-windows-x86_64.zip` | The same atlas and tools, without the Linux menu installer |
| `pantheon-3d_0.2.0_amd64.deb` | Pantheon 3D for Debian or Ubuntu |
| `pantheon-3d-0.2.0-1.x86_64.rpm` | Pantheon 3D for Fedora |

### Linux atlas

Install a Vulkan driver, then unpack the archive. Run the check first. Missing optional maps, kernels and spacecraft tracks are normal on first use.

```sh
tar -xzf pantheon-0.2.0-linux-x86_64.tar.gz
cd pantheon-0.2.0-linux-x86_64
./pantheon-cli --doctor
./pantheon
```

Run `scripts/install-desktop.sh` from this folder to create a menu entry. Keep the folder in place. The `--uninstall` option removes the entry.

### Windows atlas

Extract the ZIP and run `pantheon-cli.exe --doctor`, then `pantheon.exe`. With Python 3.9 or newer, `python tools\fetch_data.py --no-kernels` adds surface maps and spacecraft tracks.

The release workflow checks the Windows command line and a headless render with WARP. The interactive window remains untested on this version. [Known issues](KNOWN_ISSUES.md#windows) covers the Windows build and platform limits.

### Pantheon 3D packages

Install the package for your distribution, then run `pantheon-3d`.

```sh
# Debian or Ubuntu
sudo apt install ./pantheon-3d_0.2.0_amd64.deb

# Fedora
sudo dnf install ./pantheon-3d-0.2.0-1.x86_64.rpm
```

The packages put catalogues in `/usr/share/pantheon`. To add data for your account, run `python3 /usr/share/pantheon/tools/fetch_data.py --no-kernels`. The window looks in `~/.local/share/pantheon/assets` before the packaged folder. WebKit stores its cache and first-run flag in `~/.local/share/pantheon/webview-data`.

## Optional data

A fresh checkout includes star, exoplanet and coastline catalogues. You can explore immediately. Until you download the other files, planets have generated surfaces, positions use approximate orbital elements and spacecraft are absent. The view menu identifies these fallbacks.

From the Linux atlas directory or repository root, use Python 3.9 or later. List the files first, then choose the download you want.

```sh
tools/fetch_data.py --list        # local files and remaining download size
tools/fetch_data.py --no-kernels  # maps and tracks, about 63 MB
tools/fetch_data.py               # full set including JPL kernels, about 3.2 GB
```

The downloader checks size and SHA-256 for kernels, maps and Natural Earth files. Running it again replaces missing or damaged copies. A failed transfer leaves the existing file in place. Gaia, exoplanet and Horizons data can change at the source and have no fixed digest.

Use `pantheon-cli --doctor` to check the result. For a separate asset directory, set `PANTHEON_ASSETS` to the folder containing `data` and `fonts`. Pass its `data` subdirectory to `tools/fetch_data.py --dest`. Use `PANTHEON_TEX_MAX` to cap map resolution on a smaller GPU.

## Moving around

Try `/`, search for Saturn and press Enter. Press `F` to fly there and `H` to return to Earth. The top left shows your location, the width of the view, light travel time across it and the source of the picture. Click an edge arrow to reach an off-screen selection or the Sun.

| Input | What it does |
|---|---|
| Scroll, or pinch | Zoom at the pointer. Hold Shift for fine control |
| Drag | Move. A flick keeps drifting |
| Right-drag, or Shift-drag | Tilt and turn the view |
| Click | Open a card by clicking the object or its name |
| Double-click | Fly there. On empty space, zoom in |
| `/` or `Ctrl K` | Search for anything, then arrow keys and Enter |
| The scale on the right | Click a name to go there, drag to scrub through all of it |
| `H` | Fly home to Earth |
| `Backspace` | Back to the previous view |
| `+` `-`, arrows or `W A S D` | Zoom and move from the keyboard |
| `F` | Fly to the selection |
| `0` | Level the view |
| `Space` | Run or pause time |
| `[` `]` | Slower, faster |
| `N` | Back to now |
| `T` | Colour everything by evidence |
| `G` | Gravity field of the selected body |
| `Y` | Schematic spacing for exoplanet systems |
| `M` | Ambience |
| `Esc` | Close, or clear the selection |
| `?` | Show keyboard shortcuts |

## Reading the evidence

Press `T` to colour the map by evidence class. The legend lists just the classes in view. On an object card, **Where this comes from** lists the source, citation and reference frame for each value.

| You see | It is | Class |
|---|---|---|
| Planet and moon positions | JPL DE440s and satellite kernels, with Standish and mean elements outside coverage or without kernels. Our Moon's fallback is about 1° off on average from 1950 to 2050 (3.2° at worst), and worse outside that | measured / modeled |
| The moons of Uranus | Always mean elements, because no Uranian kernel is downloaded. Where each sits along its orbit is chosen for legibility | modeled / illustrative |
| Spacecraft paths | JPL Horizons vectors, Hermite-interpolated, never extrapolated | measured |
| Nearby stars and the naked-eye sky | ESA Gaia DR3. The nearby sample uses the 12,000 largest parallaxes among sources brighter than G 16 with parallaxes known to 10%. It reaches about 35 pc and omits fainter stars within that radius. The atlas also includes every source brighter than G 6 | measured |
| Exoplanet periods, sizes and hosts | NASA Exoplanet Archive | measured |
| Orientation of exoplanet orbits, their phases | A convention. Most systems have no known orientation | illustrative |
| Body orientation | IAU 2015 rotation elements, small terms omitted | modeled |
| Planet, Moon and Sun surfaces | Solar System Scope maps, based on NASA data. The publisher tunes the colour and fills unmapped gaps with fictional terrain | inferred |
| Clouds | A single snapshot in the map set | inferred |
| Moons other than ours, and Pluto | Generated surfaces without maps | procedural |
| Rings | Saturn's radial profile from a map, Uranus's from embedded zones. Shadows use the real sun direction | modeled |
| The sky behind the solar system | ESO's all-sky photograph, correct in direction, seen through a nominal lens because the atlas camera has no true field of view | measured |
| Atmosphere glow, the Sun's corona and motion | Shading choices, exaggerated to be visible | illustrative |
| Relief on rocky bodies | Estimated from image brightness | illustrative |
| Asteroid, Kuiper and Oort samples, the heliosphere's shape | Sampled regions with the Kirkwood gaps in their observed locations | illustrative |
| The Milky Way | Stylised arms pass near their real distances along the Sun's azimuth | procedural |
| Faint stars beyond the nearby sample, distant galaxies | Illustrative dust, kept out of the sphere where this atlas has the dense Gaia sample. A ring marks that sphere's edge, measured from the loaded catalog | procedural |
| Local Group and cluster positions | Compiled literature values, approximate sizes | measured |
| Their appearance, halos, the cosmic web's filaments | Generated shapes and filaments | illustrative |

Time calculations use TDB. The display shows UTC. See [known issues](KNOWN_ISSUES.md) for limits on accuracy and coverage.

## Command line

To render a single frame without a window, run the following command in the extracted Linux archive.

```sh
./pantheon-cli --shot earth --size 640x360 --out shots
```

Open `shots/earth.png`. Use `--list-shots` for other presets. To render a custom flight, record it in the view menu, save it and pass the file to `--path`.

```
pantheon                                 the interactive atlas
pantheon --list-shots                    preset scenes
pantheon --shot NAME[,NAME] [--size WxH] [--out DIR]    render without a window
pantheon --sweep [--size WxH] [--out DIR]   one frame per half decade, Earth to the web
pantheon --bench [--size WxH] [--scenes a,b]   frame cost on this GPU
pantheon --path FILE.json [--fps N] [--size WxH] [--out DIR]   render a recorded flight
pantheon --doctor                        GPU, kernels, datasets
pantheon-cli ...                         the same, always with console output
```

In a source build, use `target/release/pantheon-cli`. If your machine exposes several graphics backends, set `WGPU_BACKEND=vulkan` for headless exports and check `--doctor` for the selected adapter. This setting applies to the updated source build.

## Pantheon 3D

Drag to orbit, scroll to change scale and click a name to fly there. The ruler on the left jumps to a place. Use `/` to search for planets, moons, stars, exoplanet hosts, galaxies and clusters. Back and Home stay on screen.

| Key | Action |
| --- | --- |
| `F` or `W A S D` | Enter free flight. Speed follows distance to the nearest object. |
| `L` | Enable mouse-look. Press `Esc` to release it. |
| `P` | Start the tour. |
| `Space` | Pause time. |
| `Esc` | Back out one step. |
| `?` | Show all keys. |

Hover over a card's labels for sources. With the kernels installed, positions cover the planets, the Moon and the moons of Mars, Jupiter, Saturn, Neptune and Pluto. Uranian moons use mean elements. Without the downloads, Earth uses real outlines with painted colours and the sky falls back to a model of the Galaxy.

The [evidence table](#reading-the-evidence) applies here too. The 3D view models atmospheres, ring lighting and the appearance of eclipses. It draws Earth and Mars with atmospheres about 1.5 times their true height so the edge stays visible. Fine surface detail, other stars' surfaces and exoplanet appearances are illustrative. Cloud patterns come from one saved snapshot.

### Quality and troubleshooting

Automatic quality measures frame cost and chooses among four tiers. The Quality menu shows the measurements and lets you lock a tier. Run `PANTHEON_START_URL='/?fps' pantheon-3d` for an on-screen frame readout.

On NVIDIA systems, the app normally sets `WEBKIT_DMABUF_RENDERER_FORCE_SHM=1` before opening the window. This avoids a WebKitGTK crash on Wayland and a blank window on X11. It honours your settings for that variable and `WEBKIT_DISABLE_DMABUF_RENDERER`. With older WebKitGTK versions, try `WEBKIT_DISABLE_DMABUF_RENDERER=1` for “Error 71”.

### Local server

The window and its HTTP server run in one process. Closing the window stops both. The server binds to `127.0.0.1`, checks the origin and accepts a Host of `127.0.0.1:<port>` or `localhost:<port>`. It serves the page's own files and keeps kernels and other disk files private. See [the server code](src/serve.rs).

**Leave test hooks off during normal use.** With `PANTHEON_QA=1` and `/?qa` open, other programs on this computer can run scripts in the window.

## Run it on Linux

For a source build, install [rustup](https://rustup.rs) and a Vulkan driver. The repository pins Rust. Choose the package command for your distribution.

```sh
# Fedora
sudo dnf install gcc pkgconf-pkg-config alsa-lib-devel libxkbcommon-devel wayland-devel libX11-devel

# Debian, Ubuntu
sudo apt install build-essential pkg-config libasound2-dev libxkbcommon-dev libwayland-dev libx11-dev
```

Build and start the native atlas from the repository root.

```sh
cargo build --release --locked --bin pantheon --bin pantheon-cli
./target/release/pantheon
```

Add `--no-default-features` to build without ALSA. In a build with sound, ambience stays off until you enable it.

### Build Pantheon 3D

The window uses [Wisp](https://github.com/draconitic-labs/wisp) and [wisp-webview](https://github.com/draconitic-labs/wisp-webview) to load WebKitGTK. The three.js renderer is bundled. It needs no separate build.

```sh
sudo dnf install webkit2gtk4.1              # Debian, Ubuntu: libwebkit2gtk-4.1-0
cd src-tauri && CARGO_TARGET_DIR=../target-3d cargo build --release --locked
../target-3d/release/pantheon-3d
```

A source build stores WebKit data beside its binary. The graphics driver may also create its own shader caches under `~/.cache`.

### Install desktop entries from source

From the repository root, run `scripts/install-desktop.sh` to build both apps and add menu entries and icons under `~/.local`. Pass `--no-3d` for the atlas alone. The installer refuses to overwrite unrelated entries or icons. Paths containing `$`, a backtick, `"`, `\` or `%` are unsupported.

`scripts/install-desktop.sh --uninstall` removes the entries and icons and refreshes the caches. Atlas settings remain in `~/.config/pantheon`.

## Graphics

The native atlas renders in physical pixels on a 16-bit floating-point HDR canvas with 4× MSAA, a depth buffer, mip-chain bloom and AgX tone mapping. It tessellates and clips orbit lines in 64-bit precision before converting to 32-bit. Worker threads decode maps, which upload in slices.

At 2560×1440, headless frames on an RTX 4060 took about 1.5–5.5 ms depending on the scene. Measure your own system with `pantheon --bench`.

## Layout of the code

Both renderers use metres, TDB Julian dates and a heliocentric ecliptic J2000 root frame. A body's +Y axis points to the pole, +X to the prime meridian and −Z east.

The atlas uses an orthographic camera with a 64-bit centre and a metres-per-pixel scale. It sends screen-space primitives to the GPU. Pantheon 3D keeps its camera at the origin and moves each group relative to it every frame, using JavaScript doubles and a logarithmic depth buffer.

| Source | Responsibility |
| --- | --- |
| [Frames](src/frames.rs) and [atlas](src/atlas.rs) | Coordinates, camera, flight paths and scale bands |
| [Engine](src/engine/) and [WGSL](shaders/) | Rendering and surface maps |
| [Application](src/app.rs) and [UI](src/app/) | State, input, layout, search and settings |
| [Simulation](src/sim.rs) and [SPICE](src/spice.rs) | Time, Kepler propagation, N-body islands, gravity and the NAIF kernel reader |
| [Data](src/data.rs) and [evidence](src/evidence.rs) | Datasets and source labels |
| [Web renderer](pantheon-web/), [window](src-tauri/) and [server](src/serve.rs) | Pantheon 3D |
| [Tools](tools/) and [scripts](scripts/) | Data, icons and desktop installation |

Run `cargo test --lib --bins` for the frame, time, layout and local server tests. Run `python3 tools/test_fetch_data.py` to check failed and incomplete downloads. Tests that need missing data print `SKIPPED` with a reason. CI renders on Mesa lavapipe and sets `PANTHEON_REQUIRE_GPU=1` to fail if rendering is unavailable.

## License

The code uses the [MIT licence](LICENSE). Data, imagery and fonts have [separate terms](NOTICE). **Bundled Gaia data is for non-commercial use** under CC BY-NC 3.0 IGO.
