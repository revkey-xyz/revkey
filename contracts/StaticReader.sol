// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Asks many contracts in one eth_call without letting any of them change something for the ones after it.
/// It is never deployed: the page hands this code to the node together with each read (a state override).
contract StaticReader {
    struct Ask {
        address target;
        bool allowFailure;
        bytes callData;
    }

    struct Said {
        bool success;
        bytes returnData;
    }

    /// Longer answers are cut here. Nothing the page asks needs more.
    uint256 private constant MOST = 1024;

    /// Same shape as Multicall3's aggregate3, but every question is a STATICCALL.
    function aggregate3(Ask[] calldata asks) external view returns (Said[] memory out) {
        out = new Said[](asks.length);
        for (uint256 i; i < asks.length; ++i) {
            address target = asks[i].target;
            bytes memory question = asks[i].callData;
            bytes memory answer;
            bool ok;
            assembly {
                ok := staticcall(gas(), target, add(question, 32), mload(question), 0, 0)
                let size := returndatasize()
                if gt(size, MOST) { size := MOST }
                answer := mload(64)
                mstore(answer, size)
                returndatacopy(add(answer, 32), 0, size)
                mstore(64, add(answer, and(add(size, 63), not(31))))
            }
            out[i] = Said(ok, answer);
        }
    }
}
