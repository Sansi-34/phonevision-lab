# Third-Party Notices — Continuum (PhoneVision Lab Web Portable)

Continuum is released under the MIT License (see `LICENSE`).
The portable desktop bundle includes the following third-party open-source components:

- **CPython (Python Standard Library & Tcl/Tk)**
  - License: Python Software Foundation License (PSF-2.0) / Tcl/Tk License
  - Website: https://www.python.org/
- **OpenCV (`opencv-python`)**
  - License: Apache License 2.0
  - Website: https://opencv.org/
- **NumPy**
  - License: BSD 3-Clause License
  - Website: https://numpy.org/
- **Pillow (PIL Fork)**
  - License: Historical Permission Notice and Disclaimer (HPND) / MIT-CMU
  - Website: https://python-pillow.org/
- **Requests (`requests`, `urllib3`, `charset-normalizer`, `idna`, `certifi`)**
  - License: Apache-2.0 / MIT / BSD-3-Clause / MPL-2.0
  - Website: https://requests.readthedocs.io/
- **PyInstaller Bootloader** (used in self-contained native portable builds)
  - License: GPL-2.0 with PyInstaller Bootloader Exception (allows distribution of bundled applications under their own license)
  - Website: https://pyinstaller.org/

Notes:
- This portable build intentionally omits PySide6/Qt and TensorFlow to keep the download compact.
- Optional local model training requires installing TensorFlow separately as described in `README.txt`.
